// "Films like X" from verified catalog facts only: Wikidata genre labels, directors, cast and franchise membership.
// Nothing here knows a film title. Genre labels are split into words so "psychological thriller" is close to
// "thriller film" and "romantic comedy film" is close to both "romance film" and "comedy film"; rare words count
// for more than common ones, so a shared "psychological" says more than a shared "drama".

export interface Traits {
	id: string;
	year: number | null;
	genres: string[];
	directors: string[];
	cast: string[];
	seriesIds: string[];
}

export interface Similarity {
	score: number;
	/** The genre words both films carry, rarest first: shown to the viewer as the reason. */
	sharedWords: string[];
	sharedDirector: boolean;
	sharedSeries: boolean;
	sharedCast: number;
}

const GENERIC = new Set([
	'film',
	'films',
	'movie',
	'movies',
	'related',
	'based',
	'genre',
	'and',
	'of'
]);
// Spelling variants of one idea in Wikidata labels, so they compare equal. Vocabulary only.
const SAME: Record<string, string> = {
	romantic: 'romance',
	romances: 'romance',
	comedies: 'comedy',
	thrillers: 'thriller',
	horrors: 'horror',
	dramas: 'drama',
	documentaries: 'documentary',
	scifi: 'science fiction'
};

/** The comparable words of one genre label: "romantic comedy film" -> ["romance", "comedy"]. */
export function genreWords(label: string): string[] {
	let words = label
		.toLowerCase()
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.split(/[^a-z0-9]+/)
		.filter((w) => w.length > 1 && !GENERIC.has(w));
	// "science fiction" is one idea: "fiction" alone would match any film labelled with it.
	if (words.includes('science') && words.includes('fiction'))
		words = [...words.filter((w) => w !== 'science' && w !== 'fiction'), 'science fiction'];
	return [...new Set(words.map((w) => SAME[w] ?? w))];
}

const wordsOf = (genres: string[]) => [...new Set(genres.flatMap(genreWords))];

/**
 * Each word of a genre label counts 1/k when the label has k words, so one idea written with two words ("time-travel
 * film") weighs the same as one written with one ("thriller film"). Wikidata genre lists are long and uneven.
 */
function weightedWords(genres: string[]): Map<string, number> {
	const out = new Map<string, number>();
	for (const g of genres) {
		const ws = genreWords(g);
		for (const w of ws) out.set(w, Math.max(out.get(w) ?? 0, 1 / ws.length));
	}
	return out;
}

/** Shared words regrouped the way the anchor wrote them: "time" + "travel" -> "time travel". */
function phrases(anchorGenres: string[], both: Set<string>, idf: (w: string) => number): string[] {
	const out = new Map<string, number>();
	for (const g of anchorGenres) {
		const ws = genreWords(g).filter((w) => both.has(w));
		if (!ws.length) continue;
		const key = ws.join(' ');
		out.set(key, Math.max(out.get(key) ?? 0, ...ws.map(idf)));
	}
	return [...out.entries()].sort((x, y) => y[1] - x[1]).map(([k]) => k);
}

/** Inverse document frequency of each genre word over a pool of films. */
export function buildIdf(pool: Array<{ genres: string[] }>): (word: string) => number {
	const df = new Map<string, number>();
	for (const f of pool) for (const w of wordsOf(f.genres)) df.set(w, (df.get(w) ?? 0) + 1);
	const n = pool.length + 1;
	return (w) => Math.log((n + 1) / ((df.get(w) ?? 0) + 1)) + 0.25;
}

const shared = <T>(a: T[], b: T[]) => {
	const s = new Set(b);
	return [...new Set(a)].filter((x) => s.has(x));
};

const W_DIRECTOR = 0.2;
const W_SERIES = 0.5;
const W_CAST = 0.06;
const W_YEAR = 0.1;

export function similarity(anchor: Traits, cand: Traits, idf: (w: string) => number): Similarity {
	const a = weightedWords(anchor.genres);
	const c = weightedWords(cand.genres);
	const sum = (m: Map<string, number>, pick: (w: string) => number) =>
		[...m.keys()].reduce((t, w) => t + idf(w) * pick(w), 0);
	const both = new Set([...a.keys()].filter((w) => c.has(w)));
	let common = 0;
	let union = 0;
	for (const w of new Set([...a.keys(), ...c.keys()])) {
		const wa = a.get(w) ?? 0;
		const wc = c.get(w) ?? 0;
		common += idf(w) * Math.min(wa, wc);
		union += idf(w) * Math.max(wa, wc);
	}
	// Recall of the anchor's own traits matters most ("does it have what X has"); Jaccard keeps broad films from winning.
	const genre =
		a.size && c.size ? 0.7 * (common / sum(a, (w) => a.get(w) ?? 0)) + 0.3 * (common / union) : 0;
	const sharedDirector = shared(anchor.directors, cand.directors).length > 0;
	const sharedSeries = shared(anchor.seriesIds, cand.seriesIds).length > 0;
	const sharedCast = shared(anchor.cast, cand.cast).length;
	const gap = anchor.year !== null && cand.year !== null ? Math.abs(anchor.year - cand.year) : null;
	const score =
		genre +
		(sharedDirector ? W_DIRECTOR : 0) +
		(sharedSeries ? W_SERIES : 0) +
		Math.min(sharedCast, 3) * W_CAST +
		(gap === null ? 0 : W_YEAR * Math.exp(-gap / 15));
	return {
		score,
		sharedWords: phrases(anchor.genres, both, idf),
		sharedDirector,
		sharedSeries,
		sharedCast
	};
}

/** A film is a plausible "like X" only with a verified link: a genre word, a director, a franchise or cast. */
export const isLinked = (s: Similarity) =>
	s.sharedWords.length > 0 || s.sharedDirector || s.sharedSeries || s.sharedCast > 0;

/** Ranked neighbours of `anchor` in `pool`, best first. The anchor itself is never returned. */
export function rankSimilar(
	anchor: Traits,
	pool: Traits[],
	opts: { limit?: number; boost?: ReadonlyMap<string, number> } = {}
): Array<Similarity & { id: string }> {
	const idf = buildIdf([anchor, ...pool]);
	return pool
		.filter((f) => f.id !== anchor.id)
		.map((f) => {
			const s = similarity(anchor, f, idf);
			return { ...s, score: s.score + (opts.boost?.get(f.id) ?? 0), id: f.id };
		})
		.filter(isLinked)
		.sort((x, y) => y.score - x.score || (x.id < y.id ? -1 : 1))
		.slice(0, opts.limit ?? 20);
}

/** Words for the reason line: the rarest shared genre words, at most three, as they appear in the labels. */
export const describeLink = (s: Similarity): string => {
	const parts: string[] = [];
	if (s.sharedSeries) parts.push('same franchise');
	if (s.sharedDirector) parts.push('same director');
	if (s.sharedWords.length) parts.push(s.sharedWords.slice(0, 3).join(', '));
	return parts.join('; ');
};
