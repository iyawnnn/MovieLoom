// Attach TMDB records to films that already carry an IMDb id: tmdb_id, the film_tmdb row (text, genres, keywords, credits,
// recommendation ids) and artwork REFERENCES (image.tmdb.org URLs in Postgres; /art fetches on demand, docs/ARTWORK.md).
// Identity never changes: films.id stays the Wikidata id. TMDB's own `imdb_id` must equal ours or the film goes to review.
// Terms: stored TMDB data is refreshed or deleted within 150 days (TMDB_MAX_CACHE_DAYS); see docs/PROVIDERS.md.
import { and, eq, ne, sql } from 'drizzle-orm';
import * as s from '../db/schema';
import type { Db } from '../db/types';
import { parseArtSource } from '../art/source';
import { TmdbAuthError, type TmdbDetails, type TmdbLookup } from './tmdb';

/** `tmdbId` set means the TMDB id is already known (a refresh): the IMDb lookup is skipped. */
export type Target = { id: string; imdb: string; tmdbId?: number };
export type Deps = {
	tmdb: {
		byImdb(imdb: string): Promise<TmdbLookup>;
		details(id: number): ReturnType<ReturnType<typeof import('./tmdb').createTmdb>['details']>;
	};
	now(): Date;
};
export type Stats = {
	processed: number;
	attached: number;
	posters: number;
	backdrops: number;
	notFound: number;
	review: number;
	adult: number;
	errors: number;
	stoppedBy: 'rate_limited' | 'errors' | null;
	failures: string[];
};

const IMG = 'https://image.tmdb.org/t/p';
const names = (xs: { name: string }[] | undefined, n: number) =>
	(xs ?? [])
		.map((x) => x.name?.trim())
		.filter(Boolean)
		.slice(0, n);
const ids = (r: { results?: { id: number }[] } | undefined, n: number) =>
	(r?.results ?? [])
		.map((x) => x.id)
		.filter((x) => Number.isInteger(x))
		.slice(0, n);

/** US age rating from TMDB release dates: theatrical (type 3) first, then any other release that carries one. */
export function usCertification(d: TmdbDetails): string | null {
	const us = d.release_dates?.results?.find((r) => r.iso_3166_1 === 'US')?.release_dates ?? [];
	const pick = (f: (x: { certification?: string; type?: number }) => boolean) =>
		us.find((x) => f(x) && x.certification?.trim())?.certification?.trim();
	return pick((x) => x.type === 3) ?? pick(() => true) ?? null;
}

/** The fields kept from a details response. Pure, so the mapping is testable without a database. */
export function toRecord(d: TmdbDetails) {
	const director = (d.credits?.crew ?? []).filter((c) => c.job === 'Director');
	return {
		tmdbId: d.id,
		overview: d.overview?.trim() || null,
		tagline: d.tagline?.trim() || null,
		genres: names(d.genres, 8),
		keywords: names(d.keywords?.keywords, 40),
		cast: names(d.credits?.cast, 12),
		directors: names(director, 4),
		originalLanguage: d.original_language || null,
		adult: d.adult === true,
		recommendations: ids(d.recommendations, 20),
		similar: ids(d.similar, 20),
		voteAverage: typeof d.vote_average === 'number' ? d.vote_average : null,
		voteCount: Number.isInteger(d.vote_count) ? d.vote_count! : null,
		popularity: typeof d.popularity === 'number' ? d.popularity : null,
		certification: usCertification(d),
		status: d.status?.trim() || null
	};
}

async function queueReview(db: Db, t: Target, why: string, extra: Record<string, unknown>) {
	const open = await db
		.select({ id: s.matchReview.id })
		.from(s.matchReview)
		.where(
			and(
				eq(s.matchReview.filmId, t.id),
				sql`${s.matchReview.candidate}->>'provider' = 'tmdb'`,
				sql`${s.matchReview.signals}->>'reason' = ${why}`
			)
		)
		.limit(1);
	if (open.length) return;
	await db.insert(s.matchReview).values({
		filmId: t.id,
		candidate: { provider: 'tmdb', filmId: t.id, imdb: t.imdb, ...extra },
		signals: { reason: why }
	});
}

export async function enrichTmdbFilms(
	db: Db,
	deps: Deps,
	targets: Target[],
	o: { maxErrors?: number } = {}
): Promise<Stats> {
	const maxErrors = o.maxErrors ?? 5;
	const st: Stats = {
		processed: 0,
		attached: 0,
		posters: 0,
		backdrops: 0,
		notFound: 0,
		review: 0,
		adult: 0,
		errors: 0,
		stoppedBy: null,
		failures: []
	};
	let streak = 0;
	const fail = (t: Target, why: string) => {
		st.errors++;
		streak++;
		st.failures.push(`${t.id}: ${why}`);
		if (streak >= maxErrors) st.stoppedBy = 'errors';
	};
	for (const t of targets) {
		if (st.stoppedBy) break;
		st.processed++;
		try {
			await one(t);
		} catch (e) {
			// A dropped connection costs one film, not the run; a bad token ends it (nothing else could succeed).
			if (e instanceof TmdbAuthError) throw e;
			fail(t, `${(e as Error).name}`);
		}
		if (st.stoppedBy) break;
	}
	return st;

	async function one(t: Target) {
		const found: TmdbLookup = t.tmdbId
			? { kind: 'found', movie: { id: t.tmdbId } }
			: await deps.tmdb.byImdb(t.imdb);
		if (found.kind === 'rate_limited') {
			st.stoppedBy = 'rate_limited';
			return;
		}
		if (found.kind === 'error') {
			fail(t, found.why);
			return;
		}
		const at = deps.now().toISOString();
		if (found.kind === 'not_found') {
			st.notFound++;
			streak = 0;
			// Remembered so the next run does not ask again for a month.
			await db
				.update(s.films)
				.set({
					src: sql`${s.films.src} || ${JSON.stringify({ tmdbMiss: { source: 'tmdb', at } })}::jsonb`
				})
				.where(eq(s.films.id, t.id));
			return;
		}
		const det = await deps.tmdb.details(found.movie.id);
		if (det.kind === 'rate_limited') {
			st.stoppedBy = 'rate_limited';
			return;
		}
		if (det.kind !== 'found') {
			fail(t, det.kind === 'error' ? det.why : det.kind);
			return;
		}
		streak = 0;
		const d = det.movie;
		// Our IMDb id is the key we asked with, so TMDB's record must name the same one.
		if (d.imdb_id !== t.imdb) {
			st.review++;
			await queueReview(db, t, 'tmdb record names a different IMDb id', {
				tmdbId: d.id,
				tmdbImdb: d.imdb_id ?? null,
				title: d.title ?? null
			});
			return;
		}
		const held = await db
			.select({ id: s.films.id })
			.from(s.films)
			.where(and(eq(s.films.tmdbId, d.id), ne(s.films.id, t.id)))
			.limit(1);
		if (held.length) {
			st.review++;
			await queueReview(db, t, `tmdb id already held by ${held[0].id}`, { tmdbId: d.id });
			return;
		}
		const saved = await saveTmdbRecord(db, deps.now(), t, d);
		st.attached++;
		if (saved.adult) {
			await queueReview(db, t, 'tmdb flags this film adult: check its tier and Mature flag', {
				tmdbId: d.id
			});
			st.adult++;
			return;
		}
		st.posters += saved.posters;
		st.backdrops += saved.backdrops;
	}
}

/**
 * Stores TMDB's record for a film we hold: film_tmdb, films.tmdb_id and the artwork references. An adult-flagged record gets
 * no artwork (any stored earlier is removed) and the film goes straight to tier C, which hides it everywhere.
 */
export async function saveTmdbRecord(
	db: Db,
	now: Date,
	t: { id: string },
	d: TmdbDetails
): Promise<{ adult: boolean; posters: number; backdrops: number }> {
	const rec = toRecord(d);
	const at = now.toISOString();
	await db
		.insert(s.filmTmdb)
		.values({ filmId: t.id, ...rec, fetchedAt: now })
		.onConflictDoUpdate({ target: s.filmTmdb.filmId, set: { ...rec, fetchedAt: now } });
	await db
		.update(s.films)
		.set({
			tmdbId: d.id,
			src: sql`(${s.films.src} - 'tmdbMiss') || ${JSON.stringify({ tmdb: { source: 'tmdb', at } })}::jsonb`
		})
		.where(eq(s.films.id, t.id));
	if (rec.adult) {
		await db.delete(s.images).where(and(eq(s.images.filmId, t.id), eq(s.images.provider, 'tmdb')));
		await db.update(s.films).set({ tier: 'C', mature: false }).where(eq(s.films.id, t.id));
		return { adult: true, posters: 0, backdrops: 0 };
	}
	const out = { adult: false, posters: 0, backdrops: 0 };
	for (const [kind, path, size] of [
		['poster', d.poster_path, 'w500'],
		['backdrop', d.backdrop_path, 'w780']
	] as const) {
		const source = path ? parseArtSource(`${IMG}/${size}${path}`) : null;
		if (!source) continue;
		await db
			.insert(s.images)
			.values({
				filmId: t.id,
				kind,
				sourceUrl: source.href,
				provider: 'tmdb',
				attribution: { source: 'tmdb' },
				fetchedAt: now
			})
			.onConflictDoUpdate({
				target: [s.images.filmId, s.images.kind, s.images.provider],
				set: { sourceUrl: source.href, fetchedAt: now }
			});
		if (kind === 'poster') out.posters++;
		else out.backdrops++;
	}
	return out;
}

/**
 * Turns the stored TMDB ids into `related` edges between films we hold. Recommendations rank above "similar";
 * the better rank wins when a pair appears in both. Replaces the previous tmdb edges.
 */
export async function buildTmdbRelated(db: Db): Promise<number> {
	await db.delete(s.related).where(eq(s.related.source, 'tmdb'));
	const res = await db.execute(sql`
		insert into related (film_id, related_id, source, score)
		select a.film_id, b.id, 'tmdb', max(a.score)
		from (
			select ft.film_id, r.id as tmdb_id, 1.0 - (r.n - 1) * 0.02 as score
			from film_tmdb ft, unnest(ft.recommendations) with ordinality as r(id, n)
			union all
			select ft.film_id, r.id, 0.5 - (r.n - 1) * 0.01
			from film_tmdb ft, unnest(ft.similar) with ordinality as r(id, n)
		) a
		join films b on b.tmdb_id = a.tmdb_id and b.tier <> 'C'
		join films f on f.id = a.film_id and f.tier <> 'C'
		where b.id <> a.film_id
		group by a.film_id, b.id
		returning 1`);
	return (res as { rows?: unknown[] }).rows?.length ?? (res as unknown[]).length;
}
