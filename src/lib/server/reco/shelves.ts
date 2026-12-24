import { buildAffinity, eventWeight, type LibraryRow } from './affinity';
import type { RelatedEdge } from './related';
import { genreInline } from '../../genres';
import type { Tier } from '../policy/tier';

export interface CatalogFilm {
	id: string;
	title: string;
	tier: Tier;
	mature: boolean;
	genres: string[];
	directors: string[];
	popularity: number;
}

export interface ShelfItem {
	id: string;
	reason: string;
}

export interface ShelfOptions {
	includeMature?: boolean;
	limit?: number;
	/** Fewer signals than this is a cold start (FR-L4). */
	minSignals?: number;
}

const MAX_PER_DIRECTOR = 2;
const DIRECTOR_BOOST = 1.5;
const RELATED_BOOST = 2;
const COLD_REASON = 'Popular in the catalog';

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** "For you" shelf: tier A only, no films already in the library, at most 2 per director, deterministic. */
export function forYou(
	user: { events: LibraryRow[] },
	catalog: CatalogFilm[],
	related: RelatedEdge[],
	opts: ShelfOptions = {}
): ShelfItem[] {
	const { includeMature = false, limit = 20, minSignals = 3 } = opts;
	const byId = new Map(catalog.map((f) => [f.id, f]));
	// Anything already in the user's library (watched, rated, favorited, watchlisted) is not a recommendation.
	const known = new Set(user.events.map((e) => e.filmId));
	const candidates = catalog
		.filter((f) => f.tier === 'A' && (includeMature || !f.mature) && !known.has(f.id))
		.sort((a, b) => cmp(a.id, b.id));

	const aff = buildAffinity(user.events, byId);
	const cold = aff.signals < minSignals;

	// Liked films (positive weight) that anchor a "Because you ..." reason, strongest first.
	const liked = user.events
		.map((e) => ({ e, w: eventWeight(e), film: byId.get(e.filmId) }))
		.filter((x): x is { e: LibraryRow; w: number; film: CatalogFilm } => !!x.film && (x.w ?? 0) > 0)
		.sort((a, b) => b.w - a.w || cmp(a.e.filmId, b.e.filmId));
	const likedW = new Map(liked.map((x) => [x.e.filmId, x.w]));

	const scored = candidates.map((f) => {
		if (cold) return { f, score: f.popularity, reason: COLD_REASON };
		const gs = f.genres.map((g) => aff.genres.get(g) ?? 0);
		let score = gs.length ? gs.reduce((a, b) => a + b, 0) / gs.length : 0;
		for (const d of f.directors) score += DIRECTOR_BOOST * (aff.directors.get(d) ?? 0);
		let anchor: (typeof liked)[number] | undefined;
		for (const x of liked) {
			if (related.some((r) => r.filmId === x.e.filmId && r.relatedId === f.id)) {
				score += RELATED_BOOST * (likedW.get(x.e.filmId) ?? 0);
				anchor ??= x;
			}
		}
		const verb = (x: (typeof liked)[number]) =>
			x.e.rating !== null && x.e.rating >= 7
				? `rated ${x.film.title} highly`
				: x.e.favorite
					? `favorited ${x.film.title}`
					: `watched ${x.film.title}`;
		let reason = '';
		if (anchor) {
			reason = `Because you ${verb(anchor)}`;
		} else {
			// Strongest liked film by a shared director, so the reason names a person the user already rewarded.
			const byDirector = liked.find((x) => x.film.directors.some((d) => f.directors.includes(d)));
			const dir = byDirector && byDirector.film.directors.find((d) => f.directors.includes(d));
			const g = f.genres
				.filter((x) => (aff.genres.get(x) ?? 0) > 0)
				.sort((a, b) => (aff.genres.get(b) ?? 0) - (aff.genres.get(a) ?? 0) || cmp(a, b))[0];
			if (byDirector && dir) reason = `More from ${dir}, because you ${verb(byDirector)}`;
			else if (g) reason = `Because you like ${genreInline(g)}`;
		}
		return { f, score, reason };
	});

	const ranked = scored
		.filter((s) => cold || (s.score > 0 && s.reason))
		.sort((a, b) => b.score - a.score || cmp(a.f.id, b.f.id));

	const perDirector = new Map<string, number>();
	const out: ShelfItem[] = [];
	for (const { f, reason } of ranked) {
		if (out.length >= limit) break;
		if (f.directors.some((d) => (perDirector.get(d) ?? 0) >= MAX_PER_DIRECTOR)) continue;
		for (const d of f.directors) perDirector.set(d, (perDirector.get(d) ?? 0) + 1);
		out.push({ id: f.id, reason });
	}
	return out;
}
