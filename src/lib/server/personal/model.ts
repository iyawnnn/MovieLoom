// The "For you" model: content-based, no training, no AI call. Pure functions over plain data so every rule is testable.
//   interactions -> a signed, decayed affinity per film -> a taste profile over facets (genre, era, language, director)
//   candidates   -> content similarity to the profile + audience quality -> a diversified list.
// Explicit signals (favourite, like, dislike, rating) outweigh casual ones (a view, a search); everything fades with age so a
// phase from a year ago does not steer today; a few slots always go to well-rated films outside the profile.

export type SignalKind =
	'favorite' | 'rating' | 'watched' | 'watchlist' | 'like' | 'dislike' | 'view' | 'search';

export interface Interaction {
	filmId: string;
	kind: SignalKind;
	/** rating: 1..10. view/search: how many times. */
	value?: number;
	at: Date;
}

/** Days for a signal to count half as much. Taste changes slowly; browsing changes quickly. */
export const HALF_LIFE_DAYS: Record<SignalKind, number> = {
	favorite: 365,
	rating: 365,
	like: 270,
	dislike: 270,
	watched: 180,
	watchlist: 120,
	view: 21,
	search: 21
};
const BASE_WEIGHT: Record<Exclude<SignalKind, 'rating'>, number> = {
	favorite: 5,
	like: 4,
	dislike: -5,
	watched: 1.5,
	watchlist: 2,
	view: 0.4,
	search: 0.4
};
/** Kinds that say what a viewer wants on purpose. Fewer than MIN_EXPLICIT of them and the shelf starts from popularity. */
export const EXPLICIT: ReadonlySet<SignalKind> = new Set([
	'favorite',
	'rating',
	'like',
	'dislike',
	'watched',
	'watchlist'
]);
export const MIN_EXPLICIT = 3;
const DAY = 86_400_000;

/** Signed weight of one interaction at `now`. */
export function weightOf(i: Interaction, now: Date): number {
	const age = Math.max(0, (now.getTime() - i.at.getTime()) / DAY);
	const fade = 0.5 ** (age / HALF_LIFE_DAYS[i.kind]);
	if (i.kind === 'rating') return (((i.value ?? 5.5) - 5.5) / 4.5) * 4 * fade;
	const times =
		i.kind === 'view' || i.kind === 'search' ? Math.log2(1 + Math.max(1, i.value ?? 1)) : 1;
	return BASE_WEIGHT[i.kind] * times * fade;
}

/** One number per film: what the viewer thinks of it, from -8 (rejected) to 10 (loved). Interactions before `since` are ignored. */
export function affinities(
	list: Interaction[],
	now: Date,
	since: Date | null = null
): Map<string, number> {
	const out = new Map<string, number>();
	for (const i of list) {
		if (since && i.at < since) continue;
		out.set(i.filmId, (out.get(i.filmId) ?? 0) + weightOf(i, now));
	}
	for (const [id, w] of out) out.set(id, Math.max(-8, Math.min(10, w)));
	return out;
}

export function explicitCount(list: Interaction[], since: Date | null = null): number {
	return new Set(
		list.filter((i) => EXPLICIT.has(i.kind) && (!since || i.at >= since)).map((i) => i.filmId)
	).size;
}

// ---- facets --------------------------------------------------------------------------------------------------------

export interface Facts {
	id: string;
	genres: string[];
	year: number | null;
	/** ISO 639-1 original language, when known. */
	lang: string | null;
	directors: string[];
}
const FACET_WEIGHT = { genre: 1, decade: 0.4, lang: 0.5, dir: 0.7 } as const;

export function facetsOf(f: Facts): Map<string, number> {
	const m = new Map<string, number>();
	for (const g of f.genres.slice(0, 4)) m.set(`genre:${g.toLowerCase()}`, FACET_WEIGHT.genre);
	if (f.year) m.set(`decade:${Math.floor(f.year / 10) * 10}`, FACET_WEIGHT.decade);
	if (f.lang) m.set(`lang:${f.lang === 'en' ? 'en' : 'other'}`, FACET_WEIGHT.lang);
	for (const d of f.directors.slice(0, 2)) m.set(`dir:${d.toLowerCase()}`, FACET_WEIGHT.dir);
	return m;
}

export type Profile = Map<string, number>;

/**
 * The taste profile: every rated film adds its facets, signed by how much the viewer likes it. `interests` (themes asked for
 * in the assistant, already decayed) add to genre facets only. Sorted before summing so the result never depends on input order.
 */
export function buildProfile(
	aff: ReadonlyMap<string, number>,
	facts: ReadonlyMap<string, Facts>,
	interests: ReadonlyMap<string, number> = new Map()
): Profile {
	const p: Profile = new Map();
	for (const id of [...aff.keys()].sort()) {
		const f = facts.get(id);
		if (!f) continue;
		for (const [facet, w] of facetsOf(f)) p.set(facet, (p.get(facet) ?? 0) + aff.get(id)! * w);
	}
	for (const [facet, s] of interests) p.set(facet, (p.get(facet) ?? 0) + s * 0.8);
	return p;
}

const norm = (m: Map<string, number> | ReadonlyMap<string, number>) =>
	Math.sqrt([...m.values()].reduce((a, v) => a + v * v, 0));

/** Cosine between the profile and a film's facets: -1 (everything the viewer rejects) to 1 (everything they love). */
export function contentScore(profile: Profile, f: Facts): number {
	const c = facetsOf(f);
	const pn = norm(profile);
	const cn = norm(c);
	if (!pn || !cn) return 0;
	let dot = 0;
	for (const [facet, w] of c) dot += (profile.get(facet) ?? 0) * w;
	return dot / (pn * cn);
}

/** The facet labels the viewer leans toward most, strongest first (for "Because you like ..."). */
export function topFacets(profile: Profile, prefix: string, n: number): string[] {
	return [...profile]
		.filter(([k, v]) => k.startsWith(prefix) && v > 0)
		.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
		.slice(0, n)
		.map(([k]) => k.slice(prefix.length));
}

// ---- ranking -------------------------------------------------------------------------------------------------------

export interface Candidate extends Facts {
	/** 0..1 audience quality (rating weighted by votes). */
	quality: number;
	/** 0..1 closeness to the viewer's liked films in embedding space, when known. */
	semantic?: number | null;
	/** 0..1 closeness to rejected films: pushes a film down. */
	rejected?: number | null;
}
export interface Scored {
	c: Candidate;
	score: number;
	/** 'match' fits the profile; 'explore' is well rated but outside it. */
	why: 'match' | 'explore' | 'popular';
}

const W = { content: 0.35, semantic: 0.3, quality: 0.35 };

export function scoreCandidates(profile: Profile, list: Candidate[]): Scored[] {
	return list
		.map((c): Scored => {
			const content = contentScore(profile, c);
			const sem = c.semantic ?? content; // without embeddings the profile alone decides
			const score =
				W.content * content + W.semantic * sem + W.quality * c.quality - 0.4 * (c.rejected ?? 0);
			return { c, score, why: 'match' };
		})
		.sort((a, b) => b.score - a.score || (a.c.id < b.c.id ? -1 : 1));
}

const overlap = (a: Candidate, b: Candidate) => {
	const ga = new Set(a.genres.map((g) => g.toLowerCase()));
	const gb = new Set(b.genres.map((g) => g.toLowerCase()));
	const inter = [...ga].filter((g) => gb.has(g)).length;
	const union = new Set([...ga, ...gb]).size || 1;
	const sameDirector = a.directors.some((d) => b.directors.includes(d)) ? 0.25 : 0;
	return inter / union + sameDirector;
};

/**
 * Greedy diversification (maximal marginal relevance): each pick is the best remaining score minus how much it repeats what is
 * already chosen. `explore` of the `k` slots go to the best-quality films the profile does not already favour, so the shelf
 * cannot close in on one taste.
 */
export function diversify(
	scored: Scored[],
	k: number,
	opts: { profile?: Profile; explore?: number; lambda?: number } = {}
): Scored[] {
	const lambda = opts.lambda ?? 0.35;
	const explore = Math.min(opts.explore ?? 0, Math.floor(k / 2));
	const chosen: Scored[] = [];
	const pool = [...scored];
	const take = (i: number, why?: Scored['why']) => {
		const [s] = pool.splice(i, 1);
		chosen.push(why ? { ...s, why } : s);
	};
	while (chosen.length < k - explore && pool.length) {
		let best = 0;
		let bestV = -Infinity;
		pool.forEach((s, i) => {
			const v = s.score - lambda * Math.max(0, ...chosen.map((c) => overlap(c.c, s.c)));
			if (v > bestV) {
				bestV = v;
				best = i;
			}
		});
		take(best);
	}
	if (explore && opts.profile) {
		const liked = new Set(topFacets(opts.profile, 'genre:', 3));
		for (let n = 0; n < explore; n++) {
			const outside = pool
				.map((s, i) => ({ s, i }))
				.filter(
					({ s }) => s.c.genres.every((g) => !liked.has(g.toLowerCase())) && s.c.quality >= 0.5
				)
				.sort((a, b) => b.s.c.quality - a.s.c.quality || (a.s.c.id < b.s.c.id ? -1 : 1));
			if (!outside.length) break;
			take(outside[0].i, 'explore');
		}
	}
	// Anything still missing (a tiny pool) is filled in score order.
	while (chosen.length < k && pool.length) take(0);
	return chosen;
}

/** A viewer with no explicit signals yet: popular and well-rated, spread across genres and eras. */
export function coldStart(list: Candidate[], k: number): Scored[] {
	const scored = list
		.map((c): Scored => ({ c, score: c.quality, why: 'popular' }))
		.sort((a, b) => b.score - a.score || (a.c.id < b.c.id ? -1 : 1));
	return diversify(scored, k, { lambda: 0.5 }).map((s) => ({ ...s, why: 'popular' }));
}

// ---- shelf order ---------------------------------------------------------------------------------------------------

/** A small deterministic hash for rotation: the same day and key always give the same number in [0, 1). */
export function seeded(key: string): number {
	let h = 2166136261;
	for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
	return ((h >>> 0) % 10_000) / 10_000;
}

/**
 * Which secondary shelves to show: the ones closest to what the viewer likes first, the rest rotating by day, so two visits
 * on different days differ and no visit shows everything. `affinity` maps a shelf id to the facets it speaks to.
 */
export function chooseShelves(
	ids: string[],
	affinity: Record<string, string[]>,
	profile: Profile | null,
	day: string,
	show: number
): string[] {
	const liking = (id: string) =>
		profile ? (affinity[id] ?? []).reduce((a, f) => a + Math.max(0, profile.get(f) ?? 0), 0) : 0;
	const top = profile
		? [...ids]
				.filter((id) => liking(id) > 0)
				.sort((a, b) => liking(b) - liking(a) || (a < b ? -1 : 1))
				.slice(0, Math.ceil(show / 2))
		: [];
	const rest = ids
		.filter((id) => !top.includes(id))
		.sort((a, b) => seeded(`${day}:${a}`) - seeded(`${day}:${b}`));
	const picked = new Set([...top, ...rest.slice(0, show - top.length)]);
	return ids.filter((id) => picked.has(id)); // keep the shelves' own order
}
