// The "For you" shelf: stored signals -> taste profile -> candidates from the catalog -> diversified list. No AI call: the
// film embeddings it uses were computed ahead of time. A viewer with too few signals gets popular, well-rated films instead.
import { and, asc, desc, inArray, sql } from 'drizzle-orm';
import { genreLabel } from '../../genres';
import type { FilmSummary } from '../../types';
import { qualityScore } from '../catalog/quality';
import { summaryCols, toSummary, visible } from '../catalog/common';
import { films } from '../db/schema';
import type { Db } from '../db/types';
import { whenTmdb } from '../providers';
import {
	affinities,
	buildProfile,
	coldStart,
	diversify,
	explicitCount,
	MIN_EXPLICIT,
	scoreCandidates,
	topFacets,
	type Candidate,
	type Facts,
	type Profile,
	type Scored
} from './model';
import { loadSignals } from './store';

export interface ForYouItem {
	film: FilmSummary;
	reason: string;
}
export interface ForYouShelf {
	mode: 'personal' | 'popular';
	items: ForYouItem[];
	profile: Profile | null;
}

export const FOR_YOU_SHOWN = 12;
/** How many already-shown films a refresh takes into account; older ones may come round again. */
export const SEEN_MAX = 240;
const POOL_NEAR = 160;
const POOL_QUALITY = 120;
const POSITIVE_ANCHORS = 14;

const genresCol = sql<string[]>`${whenTmdb(
	() =>
		sql`coalesce((select t.genres from film_tmdb t where t.film_id = films.id and cardinality(t.genres) > 0), films.genres)`,
	() => sql`films.genres`
)}`;
const langCol = sql<string | null>`${whenTmdb(
	() => sql`(select t.original_language from film_tmdb t where t.film_id = films.id)`,
	() => sql`null`
)}`;
const directorsCol = sql<
	string[]
>`coalesce((select array_agg(p.name order by p.name) from credits c join people p on p.id = c.person_id where c.film_id = films.id and c.role = 'director'), '{}')`;

const factsCols = { genres: genresCol, lang: langCol, directors: directorsCol };

const toFacts = (r: {
	id: string;
	genres: string[];
	year: number | null;
	lang: string | null;
	directors: string[];
}): Facts => ({
	id: r.id,
	genres: r.genres,
	year: r.year,
	lang: r.lang,
	directors: r.directors
});

const literal = (v: string | null) => (v ? sql`${v}::vector` : null);

/** The mean embedding of some films, as a pgvector literal; null when none has one. */
async function centroid(db: Db, ids: string[]): Promise<string | null> {
	if (!ids.length) return null;
	try {
		const rows = await db.execute<{ c: string | null }>(
			sql`select avg(embedding)::text as c from film_embeddings where film_id in (${sql.join(
				ids.map((i) => sql`${i}`),
				sql`, `
			)})`
		);
		const list = Array.isArray(rows) ? rows : ((rows as { rows?: unknown[] }).rows ?? []);
		return (list[0] as { c: string | null } | undefined)?.c ?? null;
	} catch {
		return null; // no embeddings (or no pgvector): the profile alone decides
	}
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
/** Cosine similarity of these embeddings sits around 0.45 (unrelated) to 0.85 (very close): stretch it to 0..1. */
const stretch = (dist: number) => clamp01((1 - dist - 0.45) / 0.4);

function reasonFor(s: Scored, profile: Profile): string {
	if (s.why === 'popular') return 'Popular and well rated';
	if (s.why === 'explore') return 'Something different: well rated, outside your usual picks';
	const dirs = topFacets(profile, 'dir:', 12);
	const dir = s.c.directors.find((d) => dirs.includes(d.toLowerCase()));
	if (dir) return `More from ${dir}`;
	const liked = topFacets(profile, 'genre:', 4);
	const g = s.c.genres.find((x) => liked.includes(x.toLowerCase()));
	return g ? `Because you like ${genreLabel(g).toLowerCase()}` : 'Matches your taste';
}

export async function getForYouShelf(
	db: Db,
	userId: string,
	o: { limit?: number; now?: Date; exclude?: string[] } = {}
): Promise<ForYouShelf> {
	const now = o.now ?? new Date();
	const limit = o.limit ?? FOR_YOU_SHOWN;
	const sig = await loadSignals(db, userId, now);
	const aff = affinities(sig.interactions, now, sig.resetAt);
	const personal = explicitCount(sig.interactions, sig.resetAt) >= MIN_EXPLICIT;
	// Never recommended again: films already watched (a reset does not undo that), already in the library, or already given a "more like this" or "not for me".
	const skip = new Set([
		...sig.watched,
		...sig.saved,
		...sig.reaction.keys(),
		...(o.exclude ?? [])
	]);

	const strong = [...aff]
		.filter(([, w]) => w >= 2)
		.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
	const weak = [...aff].filter(([, w]) => w <= -2).sort((a, b) => a[1] - b[1]);
	const anchors = strong.slice(0, POSITIVE_ANCHORS).map(([id]) => id);
	const [pos, neg] = personal
		? await Promise.all([
				centroid(db, anchors),
				centroid(
					db,
					weak.slice(0, 8).map(([id]) => id)
				)
			])
		: [null, null];
	const posLit = literal(pos);
	const negLit = literal(neg);
	const dPos = posLit
		? sql<number>`(select e.embedding <=> ${posLit} from film_embeddings e where e.film_id = films.id)`
		: sql<number | null>`null`;
	const dNeg = negLit
		? sql<number>`(select e.embedding <=> ${negLit} from film_embeddings e where e.film_id = films.id)`
		: sql<number | null>`null`;
	const cols = { ...summaryCols, ...factsCols, quality: qualityScore, dPos, dNeg };
	// Quality has a floor: a handful of 9.0 votes must not reach someone's home page. The nearest films by meaning come first.
	const base = and(
		visible({}),
		// With TMDB off there is no vote count to judge by, so nothing is filtered on it.
		sql`${whenTmdb(
			() => sql`${qualityScore} >= 0.4`,
			() => sql`true`
		)}`,
		skip.size
			? sql`${films.id} not in (${sql.join(
					[...skip].map((i) => sql`${i}`),
					sql`, `
				)})`
			: undefined
	);
	const [near, best] = await Promise.all([
		posLit
			? db
					.select(cols)
					.from(films)
					.where(
						and(base, sql`exists (select 1 from film_embeddings e where e.film_id = films.id)`)
					)
					.orderBy(asc(dPos), asc(films.id))
					.limit(POOL_NEAR)
			: Promise.resolve([]),
		db
			.select(cols)
			.from(films)
			.where(base)
			.orderBy(desc(qualityScore), asc(films.id))
			.limit(POOL_QUALITY)
	]);
	const rows = new Map<string, (typeof best)[number]>();
	for (const r of [...near, ...best]) rows.set(r.id, r);
	const summaries = new Map<string, FilmSummary>();
	const pool: Candidate[] = [...rows.values()].map((r) => {
		summaries.set(r.id, toSummary(r));
		return {
			...toFacts(r),
			quality: Number(r.quality),
			semantic: r.dPos == null ? null : stretch(Number(r.dPos)),
			rejected: r.dNeg == null ? null : clamp01((0.85 - Number(r.dNeg)) / 0.4) // close to what they rejected
		};
	});

	if (!personal) {
		const picked = coldStart(pool, limit);
		return {
			mode: 'popular',
			profile: null,
			items: picked.map((s) => ({ film: summaries.get(s.c.id)!, reason: reasonFor(s, new Map()) }))
		};
	}
	// Facts for the films the profile is built from.
	const ids = [...aff.keys()].slice(0, 400);
	const known = ids.length
		? await db
				.select({ id: films.id, year: films.year, ...factsCols })
				.from(films)
				.where(inArray(films.id, ids))
		: [];
	const profile = buildProfile(aff, new Map(known.map((r) => [r.id, toFacts(r)])), sig.interests);
	const scored = scoreCandidates(profile, pool);
	const picked = diversify(scored, limit, { profile, explore: Math.max(1, Math.round(limit / 6)) });
	return {
		mode: 'personal',
		profile,
		items: picked.map((s) => ({ film: summaries.get(s.c.id)!, reason: reasonFor(s, profile) }))
	};
}

/**
 * Another selection for the same taste: the same model, without the films already shown (`seen`, oldest first, the row on screen
 * last). When too few suitable films are left it starts over, leaving out only the row on screen.
 */
export async function refreshForYou(
	db: Db,
	userId: string,
	seen: string[]
): Promise<{ items: ForYouItem[]; restarted: boolean }> {
	const next = await getForYouShelf(db, userId, { exclude: seen });
	if (next.items.length >= FOR_YOU_SHOWN || seen.length <= FOR_YOU_SHOWN)
		return { items: next.items, restarted: false };
	const again = await getForYouShelf(db, userId, { exclude: seen.slice(-FOR_YOU_SHOWN) });
	return { items: again.items, restarted: true };
}

/** The personal shelf only: empty for a viewer with too few signals (the assistant then answers generally). */
export async function getForYou(
	db: Db,
	userId: string,
	o: { limit?: number } = {}
): Promise<ForYouItem[]> {
	const s = await getForYouShelf(db, userId, o);
	return s.mode === 'personal' ? s.items : [];
}
