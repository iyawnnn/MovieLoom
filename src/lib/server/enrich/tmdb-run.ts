// Attach TMDB records to films that already carry an IMDb id: tmdb_id, the film_tmdb row (text, genres, keywords, credits,
// recommendation ids) and artwork REFERENCES (image.tmdb.org URLs in Postgres, docs/ARTWORK.md).
// Identity never changes: films.id stays the Wikidata id. TMDB's own `imdb_id` must equal ours or the film goes to review.
// Terms: stored TMDB data is refreshed or deleted within 150 days (TMDB_MAX_CACHE_DAYS); see docs/PROVIDERS.md.
import { and, eq, ne, sql } from 'drizzle-orm';
import * as s from '../db/schema';
import type { Db } from '../db/types';
import type { MediaKind } from '../../types';
import { parseArtSource } from '../art/source';
import { canonCert, isAdultCert, isUnrated, koreanCert, worstCert } from '../policy/tier';
import { isAdultLed, usableCert } from './tiers';
import { filmRow } from './tmdb-row';
import {
	TmdbAuthError,
	type TmdbDetails,
	type TmdbImage,
	type TmdbImages,
	type TmdbLookup
} from './tmdb';

/** `tmdbId` set means the TMDB id is already known (a refresh): the IMDb lookup is skipped. */
/** One of the two ids has to be known. With a TMDB id the IMDb lookup is skipped. */
export type Target = { id: string; imdb: string | null; tmdbId?: number | null };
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

/** One country's age ratings in TMDB release dates, theatrical ones (type 3) first. */
const ratingsIn = (d: TmdbDetails, country: string) =>
	(d.release_dates?.results ?? [])
		.filter((r) => r.iso_3166_1 === country)
		.flatMap((r) => r.release_dates ?? [])
		.sort((a, b) => Number(b.type === 3) - Number(a.type === 3))
		.flatMap((x) => x.certification?.trim() || []);

const PH_CERT = new Set(['G', 'PG', 'PG-13', 'R-13', 'R-16', 'SPG']);
/**
 * A film's age rating: the US one, or for a film without one the strictest the Philippine (MTRCB) and Korean boards gave. TMDB's
 * users type these in, so only values those boards give are read, and none vouches for a film an adult service made. An MTRCB R-18
 * is given for violence as well as sex, so it neither vouches for a film nor hides it: a person reviews those (docs/TIERS.md).
 */
export function filmCertification(d: TmdbDetails): string | null {
	const companies = (d.production_companies ?? []).map((c) => c.name);
	const us = usableCert(ratingsIn(d, 'US')[0] ?? null, companies);
	const ph = ratingsIn(d, 'PH').map(canonCert);
	if (!isUnrated(us) || ph.some(isAdultCert)) return us;
	const boards = [
		...ph.filter((c) => c !== null && PH_CERT.has(c)),
		...ratingsIn(d, 'KR').map(koreanCert)
	];
	return usableCert(worstCert(boards), companies) ?? us;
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
		certification: filmCertification(d),
		status: d.status?.trim() || null,
		extras: {
			releaseDate: /^\d{4}-\d\d-\d\d$/.test(d.release_date ?? '') ? d.release_date! : null,
			// The first four, and an adult service wherever it is listed: the tier rules look for one here.
			companies: names(d.production_companies, 50).filter((c, i) => i < 4 || isAdultLed(c)),
			collectionId: d.belongs_to_collection?.id ?? null,
			cast: (d.credits?.cast ?? [])
				.filter((c) => c.name?.trim())
				.slice(0, 20)
				.map((c) => ({
					name: c.name.trim(),
					character: c.character?.trim() || null,
					profile: /^\/[\w-]+\.(jpg|png)$/.test(c.profile_path ?? '') ? c.profile_path! : null
				}))
		}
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

/**
 * The films a weekly refresh reads: those without a record or with one past `days`, then recent and upcoming ones, whose dates,
 * ratings and artwork still move, then the oldest records. TMDB's change feed would not help: in a week it lists nearly every
 * recent film and over half of the rest, mostly for edits we do not store.
 */
export async function filmsDue(
	db: Db,
	o: { now: Date; days: number; limit: number }
): Promise<Target[]> {
	const at = sql`${o.now.toISOString()}::timestamptz`;
	const res = await db.execute(sql`
		select f.id, f.imdb_id as imdb, coalesce(t.tmdb_id, f.tmdb_id) as "tmdbId"
		from films f left join film_tmdb t on t.film_id = f.id
		where f.kind = 'film' and f.tier <> 'C' and (f.imdb_id is not null or f.tmdb_id is not null)
			and (t.film_id is null or t.fetched_at < ${at} - interval '6 days')
			and coalesce((f.src->'tmdbMiss'->>'at')::timestamptz, 'epoch') < ${at} - interval '30 days'
		order by (t.film_id is null or t.fetched_at < ${at} - make_interval(days => ${o.days})) desc,
			coalesce(f.release_date > (${at} - interval '550 days')::date, false) desc, t.fetched_at, f.id
		limit ${o.limit}`);
	return (res as { rows: Target[] }).rows;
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

	/** Remembered so the next run does not ask again for a month. */
	async function missing(t: Target) {
		st.notFound++;
		streak = 0;
		const src = { tmdbMiss: { source: 'tmdb', at: deps.now().toISOString() } };
		await db
			.update(s.films)
			.set({ src: sql`${s.films.src} || ${JSON.stringify(src)}::jsonb` })
			.where(eq(s.films.id, t.id));
	}

	async function one(t: Target) {
		const found: TmdbLookup = t.tmdbId
			? { kind: 'found', movie: { id: t.tmdbId } }
			: await deps.tmdb.byImdb(t.imdb ?? '');
		if (found.kind === 'rate_limited') {
			st.stoppedBy = 'rate_limited';
			return;
		}
		if (found.kind === 'error') {
			fail(t, found.why);
			return;
		}
		if (found.kind === 'not_found') return missing(t);
		const det = await deps.tmdb.details(found.movie.id);
		if (det.kind === 'rate_limited') {
			st.stoppedBy = 'rate_limited';
			return;
		}
		if (det.kind === 'not_found') return missing(t);
		if (det.kind === 'error') {
			fail(t, det.why);
			return;
		}
		if (det.kind !== 'found') return;
		streak = 0;
		const d = det.movie;
		// Our IMDb id is the key we asked with, so TMDB's record must name the same one.
		if (t.imdb && d.imdb_id !== t.imdb) {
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
	t: { id: string; kind?: MediaKind },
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
			...(t.kind === 'show' ? { tmdbTvId: d.id } : { tmdbId: d.id }),
			src: sql`(${s.films.src} - 'tmdbMiss') || ${JSON.stringify({ tmdb: { source: 'tmdb', at } })}::jsonb`
		})
		.where(eq(s.films.id, t.id));
	if (d.title?.trim()) {
		const { titleOriginal, titleEn, altTitles, searchText, year, releaseDate, ...rest } = filmRow(
			t.id,
			d,
			t.kind
		);
		const { runtime, countries, languages, genres } = rest;
		const row = { titleOriginal, titleEn, altTitles, searchText, year, releaseDate };
		// A title TMDB brought in has no other source for these. Once Wikidata has described it, Wikidata's stay.
		await db
			.update(s.films)
			.set({ ...row, runtime, countries, languages, genres })
			.where(
				sql`${s.films.id} = ${t.id} and ${s.films.src} #>> '{created,source}' = 'tmdb'
					and not exists (select 1 from jsonb_each(${s.films.src}) e where e.value->>'source' = 'wikidata')`
			);
	}
	if (rec.adult) {
		await db.delete(s.images).where(and(eq(s.images.filmId, t.id), eq(s.images.provider, 'tmdb')));
		await db.update(s.films).set({ tier: 'C', mature: false }).where(eq(s.films.id, t.id));
		return { adult: true, posters: 0, backdrops: 0 };
	}
	return { adult: false, ...(await saveTmdbImages(db, now, t.id, pickArtwork(d.images, d))) };
}

const SIZE = { poster: 'w500', backdrop: 'w1280', card: 'w780', logo: 'w500' } as const;
type Artwork = Record<keyof typeof SIZE, string | null>;

/**
 * The artwork a film is shown with, English or wordless first: a poster in English, a still without words (text is laid over
 * it), a still that carries the English title (shelf cards), and the title artwork. TMDB's own primary image is the fallback
 * for poster and backdrop, so a film with only foreign-language art still has some.
 */
export function pickArtwork(
	images: TmdbImages | undefined,
	main: { poster_path?: string | null; backdrop_path?: string | null } = {}
): Artwork {
	const best = (
		list: TmdbImage[] | undefined,
		lang: 'en' | null,
		ok: (i: TmdbImage) => boolean = () => true
	) =>
		(list ?? [])
			.filter((i) => i.file_path && (i.iso_639_1 ?? null) === lang && ok(i))
			// A lone 10/10 vote does not beat a well-liked image: votes are damped towards 5.
			.map((i) => {
				const n = i.vote_count ?? 0;
				return { path: i.file_path, score: ((i.vote_average ?? 0) * n + 5 * 3) / (n + 3) };
			})
			.sort((x, y) => y.score - x.score)[0]?.path ?? null;
	const wide = (i: TmdbImage) => (i.width ?? 0) >= 1280;
	return {
		poster: best(images?.posters, 'en') ?? best(images?.posters, null) ?? main.poster_path ?? null,
		backdrop:
			best(images?.backdrops, null, wide) ??
			main.backdrop_path ??
			best(images?.backdrops, null) ??
			best(images?.backdrops, 'en'),
		card: best(images?.backdrops, 'en', wide),
		// TMDB does not resize SVG logos.
		logo: best(images?.logos, 'en', (i) => i.file_path.endsWith('.png'))
	};
}

/** Stores references only (no image is downloaded). A kind with no artwork keeps whatever was stored before. */
export async function saveTmdbImages(
	db: Db,
	now: Date,
	filmId: string,
	art: Artwork
): Promise<{ posters: number; backdrops: number }> {
	const rows = (Object.keys(SIZE) as (keyof typeof SIZE)[]).flatMap((kind) => {
		const source = art[kind] ? parseArtSource(`${IMG}/${SIZE[kind]}${art[kind]}`) : null;
		return source
			? [
					{
						filmId,
						kind,
						sourceUrl: source.href,
						provider: 'tmdb' as const,
						attribution: { source: 'tmdb' },
						fetchedAt: now
					}
				]
			: [];
	});
	if (rows.length)
		await db
			.insert(s.images)
			.values(rows)
			.onConflictDoUpdate({
				target: [s.images.filmId, s.images.kind, s.images.provider],
				set: { sourceUrl: sql`excluded.source_url`, fetchedAt: now }
			});
	const has = (k: string) => (rows.some((r) => r.kind === k) ? 1 : 0);
	return { posters: has('poster'), backdrops: has('backdrop') };
}

/**
 * Turns the stored TMDB ids into `related` edges between films we hold. Recommendations rank above "similar";
 * the better rank wins when a pair appears in both. Replaces the previous tmdb edges.
 */
export async function buildTmdbRelated(db: Db): Promise<number> {
	// One statement, so readers and an interrupted run see the old edges or the new ones, never none.
	const res = await db.execute(sql`
		with fresh as (
			select a.film_id, b.id as related_id, max(a.score)::real as score
			from (
				select ft.film_id, r.id as tmdb_id, 1.0 - (r.n - 1) * 0.02 as score
				from film_tmdb ft, unnest(ft.recommendations) with ordinality as r(id, n)
				union all
				select ft.film_id, r.id, 0.5 - (r.n - 1) * 0.01
				from film_tmdb ft, unnest(ft.similar) with ordinality as r(id, n)
			) a
			join films f on f.id = a.film_id and f.tier <> 'C'
			-- TMDB numbers films and shows separately: a number means nothing without the kind.
			join (select id, kind, tier, coalesce(tmdb_tv_id, tmdb_id) as num from films) b
				on b.num = a.tmdb_id and b.kind = f.kind and b.tier <> 'C'
			where b.id <> a.film_id
			group by a.film_id, b.id
		), gone as (
			delete from related r where r.source = 'tmdb' and not exists (
				select 1 from fresh f where f.film_id = r.film_id and f.related_id = r.related_id)
		), saved as (
			insert into related (film_id, related_id, source, score)
			select film_id, related_id, 'tmdb', score from fresh
			on conflict (film_id, related_id, source) do update set score = excluded.score
			where related.score is distinct from excluded.score
		)
		select count(*)::int as n from fresh`);
	return (res as { rows: { n: number }[] }).rows[0].n;
}
