// Brings films into the catalog from TMDB lists (trending, now playing, upcoming, popular, evidence-based discover queries)
// and keeps ratings current from the same list data. Identity: a film TMDB links to Wikidata keeps its Q-id, any other gets
// `T<tmdb id>`. A film we already hold (same TMDB id, or same IMDb id) is never duplicated. Adult films are never imported.
// Owner-accepted licensing risk, TMDB has not granted permission: docs/PROVIDERS.md. Ingest jobs only (a test enforces it).
import { and, eq, inArray } from 'drizzle-orm';
import * as s from '../db/schema';
import type { Db } from '../db/types';
import { norm } from '../ingest/match';
import type { TmdbDetails, TmdbListItem } from './tmdb';
import { adultKeywords, classifyFilm, worstCert, type TierInput } from '../policy/tier';
import { saveTmdbRecord, usCertification } from './tmdb-run';
import { assignTiers, isBroadcast, usableCert } from './tiers';
import { saveShowParts, type ShowParts } from './tmdb-show';
import type { MediaKind } from '../../types';

/** TMDB genre -> the Wikidata-style label the rest of the catalog filters on. */
const GENRE_LABEL: Record<string, string> = {
	Action: 'action film',
	Adventure: 'adventure film',
	Animation: 'animated film',
	Comedy: 'comedy film',
	Crime: 'crime film',
	Documentary: 'documentary film',
	Drama: 'drama film',
	Family: 'family film',
	Fantasy: 'fantasy film',
	History: 'historical film',
	Horror: 'horror film',
	Music: 'musical film',
	Mystery: 'mystery film',
	Romance: 'romance film',
	'Science Fiction': 'science fiction film',
	Thriller: 'thriller film',
	War: 'war film',
	Western: 'Western film',
	// Television only.
	Reality: 'reality',
	Soap: 'soap opera',
	Talk: 'talk show',
	News: 'news'
};

export function genreLabels(names: string[]): string[] {
	const out = names.map((n) => GENRE_LABEL[n]).filter((x): x is string => !!x);
	if (names.includes('Comedy') && names.includes('Romance')) out.push('romantic comedy film');
	return out;
}

const regions = new Intl.DisplayNames(['en'], { type: 'region' });
const country = (code: string) => {
	try {
		return regions.of(code) ?? code;
	} catch {
		return code;
	}
};

/** The `films` row for a TMDB record. Pure. */
export function filmRow(id: string, d: TmdbDetails, kind: MediaKind = 'film') {
	const year = Number(d.release_date?.slice(0, 4));
	const titles = [d.title, d.original_title].filter((x): x is string => !!x?.trim());
	const original = d.original_title?.trim() || d.title!.trim();
	const imdb = d.external_ids?.imdb_id ?? d.imdb_id ?? null;
	return {
		id,
		kind,
		imdbId: imdb && /^tt\d{5,10}$/.test(imdb) ? imdb : null,
		...(kind === 'show' ? { tmdbTvId: d.id } : { tmdbId: d.id }),
		titleOriginal: original,
		titleEn: d.title?.trim() || null,
		altTitles: [...new Set(titles)].filter((t) => t !== original),
		searchText: norm(titles.join(' ')),
		year: Number.isFinite(year) ? year : null,
		releaseDate: d.release_date || null,
		runtime: d.runtime && d.runtime > 0 ? d.runtime : null,
		countries: (d.production_countries ?? []).map((c) => country(c.iso_3166_1)),
		languages: (d.spoken_languages ?? []).map((l) => l.english_name).filter(Boolean),
		genres: [
			...new Set([
				...genreLabels((d.genres ?? []).map((g) => g.name)),
				...(kind === 'show' &&
				d.original_language === 'ja' &&
				d.genres?.some((g) => g.name === 'Animation')
					? ['anime']
					: [])
			])
		],
		matchStatus: 'verified' as const,
		src: { created: { source: 'tmdb' }, tmdb: { source: 'tmdb' } }
	};
}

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
		if (plan.keep && !st.stoppedBy?.startsWith('rate')) {
			const rows = ordered
				.map((id, i) => ({ list: plan.list, filmId: known.get(id), rank: i + 1 }))
				.filter((r): r is { list: string; filmId: string; rank: number } => !!r.filmId);
			await db.delete(s.discoverList).where(eq(s.discoverList.list, plan.list));
			if (rows.length) await db.insert(s.discoverList).values(rows);
			st.ranked[plan.list] = rows.length;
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
	const input: TierInput = {
		id,
		cert: usableCert(worstCert([usCertification(d)]), show?.networks ?? []),
		genres: row.genres,
		awards: 0,
		distributors: [],
		adultSignals: adultKeywords((d.keywords?.keywords ?? []).map((k) => k.name)),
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

	const people = new Map<string, string>();
	const credits: (typeof s.credits.$inferInsert)[] = [];
	const crew = (d.credits?.crew ?? []).filter((c) => c.job === 'Director' && c.id && c.name);
	const cast = (d.credits?.cast ?? []).filter((c) => c.id && c.name).slice(0, 10);
	for (const [role, list] of [
		['director', crew],
		['cast', cast],
		// A show has no one director. Its creators are the names people search for, kept as its writers.
		['writer', det.show?.creators ?? []]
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
	await saveTmdbRecord(db, deps.now(), { id, kind }, d);
	if (det.show) await saveShowParts(db, id, det.show);
	return { kind: 'ok', filmId: id, created: true };
}

/**
 * TMDB's record for a film we already hold. An adult flag hides it (saveTmdbRecord), and the tier is recomputed from all the
 * stored evidence right away (NC-17, explicit keywords, audience size), so an interrupted run cannot leave it misclassified.
 */
async function attach(
	db: Db,
	now: () => Date,
	film: { id: string; kind: MediaKind },
	d: TmdbDetails,
	show?: ShowParts
) {
	if (show) await saveShowParts(db, film.id, show);
	await saveTmdbRecord(db, now(), film, d);
	await assignTiers(db, { now, only: [film.id] });
}
