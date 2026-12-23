export type Tier = 'A' | 'B' | 'C';

export interface TierInput {
	id: string;
	/** Trakt/MTRCB-style certification, or null when unrated. */
	cert: string | null;
	/** Wikidata genre labels. */
	genres: string[];
	/** Count of awards and nominations on Wikidata. */
	awards: number;
	/** Wikidata distributor/producer labels (P750/P272/P449). */
	distributors: string[];
}

export interface TierContext {
	/** Curated canon keyed by film id; `mature` canon is A but hidden from default shelves. */
	canon: ReadonlyMap<string, { mature: boolean }>;
	/** Mainstream distributor labels, supplied from data rather than hardcoded. */
	distributors: ReadonlySet<string>;
}

// A bare 'R' or 'NR' is deliberately absent: it is not evidence of a non-adult rating.
const ALLOWED_CERT = new Set(['G', 'PG', 'PG-13', 'R-13', 'R-16', 'SPG']);
const ADULT_CERT = new Set(['NC-17', 'R-18', 'X', 'XXX']);
const ADULT_GENRE = /erotic|pornograph|sexploitation|softcore|hardcore|bomba|pink film/i;

/**
 * Discovery tier (feasibility 7.7, lab tierV2). Adult is checked first, so it beats
 * canon, awards, ratings and distributors alike.
 */
export function classifyFilm(film: TierInput, ctx: TierContext): { tier: Tier; mature: boolean } {
	if (
		(film.cert !== null && ADULT_CERT.has(film.cert)) ||
		film.genres.some((g) => ADULT_GENRE.test(g))
	) {
		return { tier: 'C', mature: false };
	}
	const canon = ctx.canon.get(film.id);
	const mature = canon?.mature ?? false;
	if (
		canon ||
		film.awards > 0 ||
		(film.cert !== null && ALLOWED_CERT.has(film.cert)) ||
		film.distributors.some((d) => ctx.distributors.has(d))
	) {
		return { tier: 'A', mature };
	}
	return { tier: 'B', mature: false };
}
