// Brings films into the catalog from TMDB lists (trending, now playing, upcoming, popular, evidence-based discover queries)
// and keeps ratings current from the same list data. Identity: a film TMDB links to Wikidata keeps its Q-id, any other gets
// `T<tmdb id>`. A film we already hold (same TMDB id, or same IMDb id) is never duplicated. Adult films are never imported.
// Owner-accepted licensing risk, TMDB has not granted permission: docs/PROVIDERS.md. Ingest jobs only (a test enforces it).
import { and, eq, inArray, sql } from 'drizzle-orm';
import * as s from '../db/schema';
import type { Db } from '../db/types';
import { norm } from '../ingest/match';
import { filmRow } from './tmdb-row';
import type { TmdbDetails, TmdbListItem } from './tmdb';
import { classifyFilm, worstCert, type TierInput } from '../policy/tier';
import { saveTmdbRecord, filmCertification } from './tmdb-run';
import { adultEvidence, assignTiers, isBroadcast, usableCert } from './tiers';
import { saveShowParts, type ShowParts } from './tmdb-show';
import type { MediaKind } from '../../types';

export type Stats = {
	listed: number;
	existing: number;
	imported: number;
	attached: number;
	skippedAdult: number;
	skippedWeak: number;
	refreshed: number;
	ranked: Record<string, number>;
	errors: number;
	/** Lists TMDB could not serve in full. What was stored for them stays. */
	failedLists: string[];
	stoppedBy: 'rate_limited' | 'cap' | null;
	failures: string[];
	/** What was listed but not imported, once per title, for the batch report. Errors are in `failures`. */
	skipped: Skip[];
};

export type Skip = { list: string; tmdbId: number; title: string; reason: string };

export type Plan = {
	/** Name stored in discover_list when `keep` is set. */
	list: string;
	path: string;
	params?: Record<string, string | number>;
	pages: number;
	/** Store this list's order in discover_list (trending, now playing, upcoming, popular). */
	keep?: boolean;
	/** A listed film needs one of these to be imported, so only recognisable films enter the catalog. */
	min: { votes?: number; popularity?: number };
};

type Net = {
	list(
		path: string,
		params?: Record<string, string | number>,
		page?: number
	): Promise<
		| { kind: 'found'; results: TmdbListItem[]; totalPages: number }
		| { kind: 'rate_limited' }
		| { kind: 'error'; why: string }
	>;
	details(
		id: number
	): Promise<
		| { kind: 'found'; movie: TmdbDetails; show?: ShowParts }
		| { kind: 'not_found' | 'rate_limited' }
		| { kind: 'error'; why: string }
	>;
};

export async function discoverTmdb(
	db: Db,
	deps: { tmdb: Net; now(): Date },
	plans: Plan[],
	/** `kind: 'show'` reads the plans as show lists; `deps.tmdb.details` must then be the client's `show`. */
	o: { maxNew?: number; kind?: MediaKind } = {}
): Promise<Stats> {
	const maxNew = o.maxNew ?? 400;
	const st: Stats = {
		listed: 0,
		existing: 0,
		imported: 0,
		attached: 0,
		skippedAdult: 0,
		skippedWeak: 0,
		refreshed: 0,
		ranked: {},
		errors: 0,
		failedLists: [],
		stoppedBy: null,
		failures: [],
		skipped: []
	};
	const number = o.kind === 'show' ? s.films.tmdbTvId : s.films.tmdbId;
	const newIds: string[] = [];
	const noted = new Set<number>();
	const skip = (list: string, tmdbId: number, title: string | undefined, reason: string) => {
		if (noted.has(tmdbId)) return;
		noted.add(tmdbId);
		// An adult title is identified by number only: its name does not belong in a report.
		st.skipped.push({ list, tmdbId, title: reason === 'adult' ? '' : (title ?? ''), reason });
	};
	const known = new Map<number, string>(); // tmdb id -> film id, filled as we go
	await finishImports(db, deps, o.kind ?? 'film', st);
	const lookup = async (ids: number[]) => {
		const todo = ids.filter((i) => !known.has(i));
		if (!todo.length) return;
		for (const r of await db
			.select({ id: s.films.id, tmdb: number })
			.from(s.films)
			.where(inArray(number, todo)))
			if (r.tmdb != null) known.set(r.tmdb, r.id);
	};

	for (const plan of plans) {
		if (st.stoppedBy === 'rate_limited') break;
		const seen = new Set<number>();
		const ordered: number[] = [];
		const items = new Map<number, TmdbListItem>();
		const adultIds: number[] = [];
		for (let page = 1; page <= plan.pages; page++) {
			const res = await deps.tmdb.list(plan.path, plan.params, page);
			if (res.kind === 'rate_limited') {
				st.stoppedBy = 'rate_limited';
				break;
			}
			if (res.kind === 'error') {
				st.errors++;
				st.failedLists.push(plan.list);
				st.failures.push(`${plan.list} p${page}: ${res.why}`);
				break;
			}
			for (const r of res.results) {
				if (seen.has(r.id)) continue;
				seen.add(r.id);
				st.listed++;
				if (r.adult) {
					st.skippedAdult++;
					adultIds.push(r.id);
					skip(plan.list, r.id, r.title, 'adult');
					continue;
				}
				ordered.push(r.id);
				items.set(r.id, r);
			}
			if (page >= res.totalPages) break;
		}
		// TMDB flags it adult: a film we already hold is hidden everywhere, not merely left out of this list.
		if (adultIds.length) await hideAdult(db, adultIds, o.kind);
		await lookup(ordered);
		for (const id of ordered) {
			if (known.has(id)) {
				st.existing++;
				continue;
			}
			const it = items.get(id)!;
			const strong =
				(plan.min.votes != null && (it.vote_count ?? 0) >= plan.min.votes) ||
				(plan.min.popularity != null && (it.popularity ?? 0) >= plan.min.popularity);
			if (!it.release_date || !strong) {
				st.skippedWeak++;
				skip(
					plan.list,
					id,
					it.title,
					it.release_date ? 'below the import floor' : 'no release date'
				);
				continue;
			}
			if (newIds.length >= maxNew) {
				st.stoppedBy = 'cap';
				skip(plan.list, id, it.title, `over this run's limit of ${maxNew} new titles`);
				continue;
			}
			try {
				const r = await importOne(db, deps, id);
				if (r.kind === 'adult') {
					st.skippedAdult++;
					skip(plan.list, id, it.title, 'adult');
				} else if (r.kind === 'rate_limited') {
					st.stoppedBy = 'rate_limited';
					break;
				} else if (r.kind === 'error') {
					st.errors++;
					st.failures.push(`${id}: ${r.why}`);
				} else {
					known.set(id, r.filmId);
					newIds.push(r.filmId);
					if (r.created) st.imported++;
					else st.attached++;
				}
			} catch (e) {
				st.errors++;
				st.failures.push(`${id}: ${(e as Error).name}`);
			}
		}
		// List rows already carry the current score and popularity: keep ratings fresh without a details call.
		for (const id of ordered) {
			const fid = known.get(id);
			const it = items.get(id)!;
			if (!fid || it.vote_count == null) continue;
			await db
				.update(s.filmTmdb)
				.set({
					voteAverage: it.vote_average ?? null,
					voteCount: it.vote_count,
					popularity: it.popularity ?? null
				})
				.where(eq(s.filmTmdb.filmId, fid));
			st.refreshed++;
		}
		if (plan.keep && st.stoppedBy !== 'rate_limited' && !st.failedLists.includes(plan.list)) {
			const ids = [...new Set(ordered.map((id) => known.get(id)).filter((x) => x !== undefined))];
			// One statement: a shelf is never seen empty, and an interrupted run leaves the old list.
			if (ids.length)
				await db.execute(sql`
					with ranked as (
						select x.id, x.n::int as n from jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb) with ordinality as x(id, n)
					), gone as (
						delete from discover_list where list = ${plan.list} and film_id not in (select id from ranked)
					)
					insert into discover_list (list, film_id, rank) select ${plan.list}, id, n from ranked
					on conflict (list, film_id) do update set rank = excluded.rank, fetched_at = now()`);
			st.ranked[plan.list] = ids.length;
		}
	}
	return st;
}

/** Films we hold that TMDB flags adult: marked in film_tmdb, TMDB artwork removed, tier C (the same as saveTmdbRecord). */
export async function hideAdult(db: Db, tmdbIds: number[], kind: MediaKind = 'film') {
	const held = await db
		.select({ id: s.films.id })
		.from(s.films)
		.where(inArray(kind === 'show' ? s.films.tmdbTvId : s.films.tmdbId, tmdbIds));
	if (!held.length) return;
	const ids = held.map((h) => h.id);
	await db.update(s.filmTmdb).set({ adult: true }).where(inArray(s.filmTmdb.filmId, ids));
	await db
		.delete(s.images)
		.where(and(inArray(s.images.filmId, ids), eq(s.images.provider, 'tmdb')));
	await db.update(s.films).set({ tier: 'C', mature: false }).where(inArray(s.films.id, ids));
}

type Imported =
	| { kind: 'ok'; filmId: string; created: boolean }
	| { kind: 'adult' }
	| { kind: 'rate_limited' }
	| { kind: 'error'; why: string };

/**
 * The row and tier a new title gets. Classified before it is stored, from the TMDB record itself: adult signals first, then
 * rating, then audience size.
 */
export function classified(id: string, d: TmdbDetails, now: Date, show?: ShowParts) {
	const row = filmRow(id, d, show ? 'show' : 'film');
	const services = [
		...(show?.networks ?? []),
		...(d.production_companies ?? []).map((c) => c.name)
	];
	const cert = usableCert(worstCert([filmCertification(d)]), services);
	const keywords = (d.keywords?.keywords ?? []).map((k) => k.name);
	const input: TierInput = {
		id,
		cert,
		genres: row.genres,
		awards: 0,
		distributors: [],
		...adultEvidence({ services, cert, genres: row.genres, keywords }),
		tmdb: {
			votes: d.vote_count ?? 0,
			popularity: d.popularity ?? 0,
			unreleased: !!d.release_date && d.release_date > now.toISOString().slice(0, 10)
		},
		show: !!show,
		broadcast: isBroadcast(show?.networks ?? [], row.countries)
	};
	return { row, ...classifyFilm(input, { canon: new Map(), distributors: new Set() }) };
}

export async function importOne(
	db: Db,
	deps: { tmdb: Pick<Net, 'details'>; now(): Date },
	tmdbId: number
): Promise<Imported> {
	const det = await deps.tmdb.details(tmdbId);
	if (det.kind === 'rate_limited') return { kind: 'rate_limited' };
	if (det.kind !== 'found')
		return { kind: 'error', why: det.kind === 'error' ? det.why : det.kind };
	const d = det.movie;
	const kind: MediaKind = det.show ? 'show' : 'film';
	const number = kind === 'show' ? s.films.tmdbTvId : s.films.tmdbId;
	// This very record is already held: importing it again changes nothing.
	const [mine] = await db.select({ id: s.films.id }).from(s.films).where(eq(number, d.id)).limit(1);
	if (mine) return { kind: 'ok', filmId: mine.id, created: false };
	const imdb = d.external_ids?.imdb_id ?? d.imdb_id ?? null;
	if (imdb) {
		const owner = await db
			.select({ id: s.films.id, kind: s.films.kind, tmdb: number })
			.from(s.films)
			.where(eq(s.films.imdbId, imdb))
			.limit(1);
		// A film and a show are never the same title, whatever id they share (a miniseries TMDB also lists as a film).
		if (owner.length && owner[0].kind !== kind) return { kind: 'error', why: 'identity conflict' };
		if (owner.length) {
			// The same film is already held: attach TMDB's record to it (an adult flag then hides it), never duplicate.
			if (owner[0].tmdb == null) await attach(db, () => deps.now(), owner[0], d, det.show);
			return { kind: 'ok', filmId: owner[0].id, created: false };
		}
	}
	const wd = d.external_ids?.wikidata_id;
	let id = `${kind === 'show' ? 'TV' : 'T'}${d.id}`;
	if (wd && /^Q\d+$/.test(wd)) {
		const [held] = await db
			.select({ id: s.films.id, kind: s.films.kind, imdb: s.films.imdbId, tmdb: number })
			.from(s.films)
			.where(eq(s.films.id, wd))
			.limit(1);
		if (held) {
			// The Wikidata id is already a film we hold: it is the same film, or an identity conflict for the owner.
			if (held.kind === kind && held.tmdb == null && (held.imdb == null || held.imdb === imdb)) {
				await attach(db, () => deps.now(), held, d, det.show);
				return { kind: 'ok', filmId: held.id, created: false };
			}
			await db.insert(s.matchReview).values({
				filmId: held.id,
				candidate: { provider: 'tmdb', filmId: held.id, tmdbId: d.id, imdb },
				signals: { reason: 'tmdb record shares this Wikidata id but not its identity' }
			});
			return { kind: 'error', why: 'identity conflict' };
		}
		id = wd;
	}
	// A film we do not hold and TMDB flags adult is never imported.
	if (d.adult || !d.title?.trim()) return { kind: 'adult' };
	const { row, tier, mature } = classified(id, d, deps.now(), det.show);
	await db
		.insert(s.films)
		.values({ ...row, tier, mature })
		.onConflictDoNothing();

	await saveImported(db, deps.now(), { id, kind }, d, det.show);
	return { kind: 'ok', filmId: id, created: true };
}

/** Everything of a new title but its `films` row. The TMDB record comes last: a title without one was interrupted. */
async function saveImported(
	db: Db,
	now: Date,
	{ id, kind }: { id: string; kind: MediaKind },
	d: TmdbDetails,
	show?: ShowParts
) {
	const people = new Map<string, string>();
	const credits: (typeof s.credits.$inferInsert)[] = [];
	const crew = (d.credits?.crew ?? []).filter((c) => c.job === 'Director' && c.id && c.name);
	const cast = (d.credits?.cast ?? []).filter((c) => c.id && c.name).slice(0, 10);
	for (const [role, list] of [
		['director', crew],
		['cast', cast],
		// A show has no one director. Its creators are the names people search for, kept as its writers.
		['writer', show?.creators ?? []]
	] as const)
		list.forEach((p, i) => {
			const pid = `T${p.id}`;
			people.set(pid, p.name);
			if (!credits.some((c) => c.personId === pid && c.role === role))
				credits.push({ filmId: id, personId: pid, role, billing: i });
		});
	if (people.size) {
		await db
			.insert(s.people)
			.values(
				[...people].map(([pid, name]) => ({
					id: pid,
					name,
					searchText: norm(name),
					src: { name: { source: 'tmdb' } }
				}))
			)
			.onConflictDoNothing();
		await db.insert(s.credits).values(credits).onConflictDoNothing();
	}
	if (show) await saveShowParts(db, id, show);
	await saveTmdbRecord(db, now, { id, kind }, d);
}

/** Titles an interrupted import left without a TMDB record. Nothing else would come back to them. */
async function finishImports(
	db: Db,
	deps: { tmdb: Pick<Net, 'details'>; now(): Date },
	kind: MediaKind,
	st: Stats
) {
	const number = kind === 'show' ? s.films.tmdbTvId : s.films.tmdbId;
	const open = await db
		.select({
			id: s.films.id,
			number,
			ours: sql<boolean>`coalesce(${s.films.src} #>> '{created,source}' = 'tmdb', false)`
		})
		.from(s.films)
		.where(
			sql`${number} is not null and ${s.films.kind} = ${kind} and ${s.films.tier} <> 'C'
				and not exists (select 1 from film_tmdb t where t.film_id = ${s.films.id})`
		)
		.limit(50);
	for (const f of open) {
		const r = await deps.tmdb.details(f.number!);
		if (r.kind === 'rate_limited') {
			st.stoppedBy = 'rate_limited';
			return;
		}
		if (r.kind === 'found') {
			// Only a title TMDB brought in lacks its credits. Another source's title has them, under other ids.
			const title = { id: f.id, kind };
			if (f.ours) {
				await saveImported(db, deps.now(), title, r.movie, r.show);
				await assignTiers(db, { now: () => deps.now(), only: [f.id], useLead: true });
			} else await attach(db, () => deps.now(), title, r.movie, r.show);
		} else {
			st.errors++;
			st.failures.push(`${f.id}: unfinished import: ${r.kind === 'error' ? r.why : r.kind}`);
		}
	}
}

/**
 * TMDB's record for a film we already hold. An adult flag hides it (saveTmdbRecord), and the tier is recomputed from all the
 * stored evidence right away (NC-17, explicit keywords, audience size), so an interrupted run cannot leave it misclassified.
 */
/**
 * Stores what TMDB says about a title we hold, and judges the title again at once: a rating or an adult flag may be new, and a run
 * can stop before the next title. The Wikipedia lead counts here as it does in `enrich:tiers --lead`, which let some titles in.
 */
export async function attach(
	db: Db,
	now: () => Date,
	film: { id: string; kind: MediaKind },
	d: TmdbDetails,
	show?: ShowParts
) {
	if (show) await saveShowParts(db, film.id, show);
	await saveTmdbRecord(db, now(), film, d);
	await assignTiers(db, { now, only: [film.id], useLead: true });
}
