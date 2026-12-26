import type { Tier } from '../policy/tier';

export interface RelFilm {
	id: string;
	tier: Tier;
	mature: boolean;
	year: number | null;
	genres: string[];
	directors: string[];
	cast: string[];
	seriesIds: string[];
}

export interface RelatedEdge {
	filmId: string;
	relatedId: string;
	source: 'wikidata' | 'trakt' | 'tmdb';
	score: number;
}

const W_SERIES = 4;
const W_DIRECTOR = 3;
const W_GENRE = 2; // times Jaccard
const W_CAST = 0.5;
const CAST_CAP = 2;
const TRAKT_SCORE = 1;
const DEFAULT_VISIBLE_SLOTS = 8;

const shared = (a: string[], b: string[]) => {
	const s = new Set(b);
	return [...new Set(a)].filter((x) => s.has(x)).length;
};

function jaccard(a: string[], b: string[]): number {
	const inter = shared(a, b);
	const union = new Set([...a, ...b]).size;
	return union ? inter / union : 0;
}

function pairScore(a: RelFilm, b: RelFilm): number {
	return (
		(shared(a.seriesIds, b.seriesIds) ? W_SERIES : 0) +
		(shared(a.directors, b.directors) ? W_DIRECTOR : 0) +
		W_GENRE * jaccard(a.genres, b.genres) +
		Math.min(shared(a.cast, b.cast) * W_CAST, CAST_CAP)
	);
}

/**
 * Related edges per film, up to `limit` each. Reserve slots for films visible in default discovery.
 * Tier C films are dropped before anything else.
 * `trakt` maps a film id to its Trakt-related film ids (same id space); unknown ids are ignored.
 * Output is sorted by filmId, then score desc, then relatedId, then source.
 */
export function buildRelated(
	films: RelFilm[],
	trakt: Record<string, string[]> = {},
	limit = 20
): RelatedEdge[] {
	const eligible = films.filter((f) => f.tier !== 'C');
	const byId = new Map(eligible.map((f) => [f.id, f]));
	const edges = new Map<string, RelatedEdge>();
	const add = (e: RelatedEdge) => edges.set(`${e.filmId}\0${e.relatedId}\0${e.source}`, e);

	for (const a of eligible) {
		for (const b of eligible) {
			if (a.id === b.id) continue;
			const score = pairScore(a, b);
			if (score > 0) add({ filmId: a.id, relatedId: b.id, source: 'wikidata', score });
		}
		for (const rid of trakt[a.id] ?? []) {
			if (rid !== a.id && byId.has(rid))
				add({ filmId: a.id, relatedId: rid, source: 'trakt', score: TRAKT_SCORE });
		}
	}

	const sorted = [...edges.values()].sort(
		(x, y) =>
			cmp(x.filmId, y.filmId) ||
			y.score - x.score ||
			cmp(x.relatedId, y.relatedId) ||
			cmp(x.source, y.source)
	);
	// Otherwise a long list of stronger unrated matches can leave the visible shelf empty.
	const count = new Map<string, number>();
	const reserved = new Set<RelatedEdge>();
	for (const edge of sorted) {
		const target = byId.get(edge.relatedId)!;
		const n = count.get(edge.filmId) ?? 0;
		if (target.tier === 'A' && !target.mature && n < Math.min(DEFAULT_VISIBLE_SLOTS, limit)) {
			reserved.add(edge);
			count.set(edge.filmId, n + 1);
		}
	}
	return sorted.filter((e) => {
		if (reserved.has(e)) return true;
		const n = count.get(e.filmId) ?? 0;
		count.set(e.filmId, n + 1);
		return n < limit;
	});
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
