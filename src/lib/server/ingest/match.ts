// Pure identity matching (SPEC FR-C2/C3), ported from the lab's decide() and verify-crew director check.
// Auto-accept only on a cross-ID agreement, or title/alt-title equality + year within 1 + director agreement.
// Everything weaker is a review decision; nothing is ever accepted on title alone.

export type Film = {
	title: string;
	year: number;
	director?: string;
	altTitles?: string[];
	imdb?: string;
	trakt?: string;
};

export type Candidate = {
	id: string;
	/** Labels, aliases and original titles of the candidate. */
	titles: string[];
	year: number | null;
	/** Director names from a second source (e.g. Trakt crew). */
	directors?: string[];
	imdb?: string;
	trakt?: string;
};

export type Decision = {
	verdict: 'accept' | 'review' | 'reject';
	pick: Candidate | null;
	reason: string;
};

export const norm = (s: string | null | undefined): string =>
	String(s ?? '')
		.normalize('NFD')
		.replace(/\p{M}+/gu, '')
		.toLowerCase()
		.replace(/[^\p{L}\p{N} ]+/gu, ' ')
		.replace(/\s+/g, ' ')
		.trim();

export function directorAgrees(director: string | undefined, names: string[] = []): boolean {
	const want = norm(director);
	return !!want && names.some((n) => norm(n) === want);
}

const idAgrees = (a: string | undefined, b: string | undefined) => !!a && !!b && a === b;
// Both sides carry the ID and the values differ: the records describe different films.
const idConflicts = (a: string | undefined, b: string | undefined) => !!a && !!b && a !== b;
const hasIdConflict = (f: Film, c: Candidate) =>
	idConflicts(f.imdb, c.imdb) || idConflicts(f.trakt, c.trakt);

export function decide(film: Film, cands: Candidate[]): Decision {
	const byId = cands.filter((c) => idAgrees(film.imdb, c.imdb) || idAgrees(film.trakt, c.trakt));
	if (byId.length === 1) {
		if (hasIdConflict(film, byId[0]))
			return { verdict: 'review', pick: byId[0], reason: 'one ID agrees but the other conflicts' };
		return { verdict: 'accept', pick: byId[0], reason: 'cross-ID agreement (IMDb or Trakt)' };
	}
	if (byId.length > 1)
		return {
			verdict: 'review',
			pick: null,
			reason: 'several candidates share an ID with the film'
		};

	// A title that normalizes to nothing must never match another one that does the same.
	const keys = new Set([film.title, ...(film.altTitles ?? [])].map(norm).filter(Boolean));
	const hits = cands.filter(
		(c) =>
			c.titles.some((t) => keys.has(norm(t))) &&
			(c.year == null || Math.abs(c.year - film.year) <= 1)
	);
	if (hits.length > 1)
		return { verdict: 'review', pick: null, reason: 'ambiguous: several title and year matches' };
	if (hits.length === 0) {
		return {
			verdict: 'reject',
			pick: null,
			reason: cands.length ? 'no candidate matches title and year' : 'no candidates'
		};
	}
	const [hit] = hits;
	if (hasIdConflict(film, hit))
		return { verdict: 'review', pick: hit, reason: 'title and year match but an ID conflicts' };
	if (hit.year == null)
		return { verdict: 'review', pick: hit, reason: 'title matches but candidate is undated' };
	if (!directorAgrees(film.director, hit.directors)) {
		return {
			verdict: 'review',
			pick: hit,
			reason: 'title and year match but no director agreement on a second source'
		};
	}
	return { verdict: 'accept', pick: hit, reason: 'title, year within 1 and director agree' };
}
