// Brings films into the catalog from TMDB lists (trending, now playing, upcoming, popular, evidence-based discover queries)
// and keeps ratings current from the same list data. Identity: a film TMDB links to Wikidata keeps its Q-id, any other gets
// `T<tmdb id>`. A film we already hold (same TMDB id, or same IMDb id) is never duplicated. Adult films are never imported.
// Owner-accepted licensing risk, TMDB has not granted permission: docs/PROVIDERS.md. Ingest jobs only (a test enforces it).
import { eq, inArray } from 'drizzle-orm';
import * as s from '../db/schema';
import type { Db } from '../db/types';
import { norm } from '../ingest/match';
import type { TmdbDetails, TmdbListItem } from './tmdb';
import { saveTmdbRecord } from './tmdb-run';
import { assignTiers } from './tiers';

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
	Western: 'Western film'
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
export function filmRow(id: string, d: TmdbDetails) {
	const year = Number(d.release_date?.slice(0, 4));
	const titles = [d.title, d.original_title].filter((x): x is string => !!x?.trim());
	const original = d.original_title?.trim() || d.title!.trim();
	const imdb = d.external_ids?.imdb_id ?? d.imdb_id ?? null;
	return {
		id,
		imdbId: imdb && /^tt\d{5,10}$/.test(imdb) ? imdb : null,
		tmdbId: d.id,
		titleOriginal: original,
		titleEn: d.title?.trim() || null,
		altTitles: [...new Set(titles)].filter((t) => t !== original),
		searchText: norm(titles.join(' ')),
		year: Number.isFinite(year) ? year : null,
		releaseDate: d.release_date || null,
		runtime: d.runtime && d.runtime > 0 ? d.runtime : null,
		countries: (d.production_countries ?? []).map((c) => country(c.iso_3166_1)),
		languages: (d.spoken_languages ?? []).map((l) => l.english_name).filter(Boolean),
		genres: [...new Set(genreLabels((d.genres ?? []).map((g) => g.name)))],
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
};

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
		| { kind: 'found'; movie: TmdbDetails }
		| { kind: 'not_found' | 'rate_limited' }
		| { kind: 'error'; why: string }
	>;
};

export async function discoverTmdb(
	db: Db,
	deps: { tmdb: Net; now(): Date },
	plans: Plan[],
	o: { maxNew?: number } = {}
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
		failures: []
	};
	const newIds: string[] = [];
	const known = new Map<number, string>(); // tmdb id -> film id, filled as we go
	const lookup = async (ids: number[]) => {
		const todo = ids.filter((i) => !known.has(i));
		if (!todo.length) return;
		for (const r of await db
			.select({ id: s.films.id, tmdb: s.films.tmdbId })
			.from(s.films)
			.where(inArray(s.films.tmdbId, todo)))
			if (r.tmdb != null) known.set(r.tmdb, r.id);
	};

	for (const plan of plans) {
		if (st.stoppedBy === 'rate_limited') break;
		const seen = new Set<number>();
		const ordered: number[] = [];
		const items = new Map<number, TmdbListItem>();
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
					continue;
				}
				ordered.push(r.id);
				items.set(r.id, r);
			}
			if (page >= res.totalPages) break;
		}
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
				continue;
			}
			if (newIds.length >= maxNew) {
				st.stoppedBy = 'cap';
				continue;
			}
			try {
				const r = await importOne(db, deps, id);
				if (r.kind === 'adult') st.skippedAdult++;
				else if (r.kind === 'rate_limited') {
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
	// New films start at tier B; classify them with the TMDB evidence just stored (adult first, then audience size).
	if (newIds.length) await assignTiers(db, { now: () => deps.now(), only: newIds });
	return st;
}

type Imported =
	| { kind: 'ok'; filmId: string; created: boolean }
	| { kind: 'adult' }
	| { kind: 'rate_limited' }
	| { kind: 'error'; why: string };

async function importOne(
	db: Db,
	deps: { tmdb: Net; now(): Date },
	tmdbId: number
): Promise<Imported> {
	const det = await deps.tmdb.details(tmdbId);
	if (det.kind === 'rate_limited') return { kind: 'rate_limited' };
	if (det.kind !== 'found')
		return { kind: 'error', why: det.kind === 'error' ? det.why : det.kind };
	const d = det.movie;
	if (d.adult || !d.title?.trim()) return { kind: 'adult' };
	const imdb = d.external_ids?.imdb_id ?? d.imdb_id ?? null;
	if (imdb) {
		const owner = await db
			.select({ id: s.films.id, tmdb: s.films.tmdbId })
			.from(s.films)
			.where(eq(s.films.imdbId, imdb))
			.limit(1);
		if (owner.length) {
			// Same film under a different TMDB-less record: attach, never duplicate.
			if (owner[0].tmdb == null) await saveTmdbRecord(db, deps.now(), owner[0], d);
			return { kind: 'ok', filmId: owner[0].id, created: false };
		}
	}
	const wd = d.external_ids?.wikidata_id;
	let id = `T${d.id}`;
	if (wd && /^Q\d+$/.test(wd)) {
		const taken = await db
			.select({ id: s.films.id })
			.from(s.films)
			.where(eq(s.films.id, wd))
			.limit(1);
		if (!taken.length) id = wd;
	}
	await db.insert(s.films).values(filmRow(id, d)).onConflictDoNothing();
	await db.update(s.films).set({ tier: 'B', mature: false }).where(eq(s.films.id, id));

	const people = new Map<string, string>();
	const credits: (typeof s.credits.$inferInsert)[] = [];
	const crew = (d.credits?.crew ?? []).filter((c) => c.job === 'Director' && c.id && c.name);
	const cast = (d.credits?.cast ?? []).filter((c) => c.id && c.name).slice(0, 10);
	for (const [role, list] of [
		['director', crew],
		['cast', cast]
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
	await saveTmdbRecord(db, deps.now(), { id }, d);
	return { kind: 'ok', filmId: id, created: true };
}
