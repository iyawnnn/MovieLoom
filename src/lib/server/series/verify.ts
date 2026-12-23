export interface SeriesFilm {
	qid: string;
	/** ISO date (YYYY or YYYY-MM-DD). */
	releaseDate: string;
	/** Film carries a P179 "part of the series" link. */
	hasSeriesLink: boolean;
	/** P1545 series ordinal, if present. */
	ordinal: number | null;
	isShortOrSpecial: boolean;
}

export interface OverrideStep {
	film: string;
	ordinal: number;
	/** Required evidence URL for the curated order. */
	source: string;
}

export interface Step {
	film: string;
	ordinal: number;
	source: string;
}

export type SeriesResult =
	| { verified: true; steps: Step[] }
	// Unverified series show films by year only: no numbers are implied.
	| { verified: false; reason: string; films: { film: string; year: number }[] };

const isHttpUrl = (s: string) => /^https?:\/\/\S+$/i.test(s);
const yearOf = (d: string) => Number.parseInt(d.slice(0, 4), 10);
const byDate = (a: SeriesFilm, b: SeriesFilm) =>
	a.releaseDate < b.releaseDate ? -1 : a.releaseDate > b.releaseDate ? 1 : 0;

/** True when the ordinals are exactly 1..n with no repeats. */
const isContiguous = (ordinals: number[]) =>
	[...ordinals].sort((a, b) => a - b).every((o, i) => o === i + 1);

/** Franchise viewing order is verified or not shown; never guessed (SPEC FR-F1..F3, feasibility 1.7). */
export function verifySeries(films: SeriesFilm[], override?: OverrideStep[]): SeriesResult {
	const features = films.filter((x) => !x.isShortOrSpecial).sort(byDate);
	const unverified = (reason: string): SeriesResult => ({
		verified: false,
		reason,
		films: features.map((x) => ({ film: x.qid, year: yearOf(x.releaseDate) }))
	});

	if (override?.length) {
		const known = new Set(films.map((x) => x.qid));
		if (override.some((s) => !isHttpUrl(s.source)))
			return unverified('override step needs a source URL');
		if (override.some((s) => !known.has(s.film)))
			return unverified('override names a film outside the series');
		if (!isContiguous(override.map((s) => s.ordinal)))
			return unverified('override numbering has a gap or repeat');
		const steps = [...override].sort((a, b) => a.ordinal - b.ordinal);
		return {
			verified: true,
			steps: steps.map((s) => ({ film: s.film, ordinal: s.ordinal, source: s.source }))
		};
	}

	if (!features.length) return unverified('no feature films in the series');
	if (features.some((x) => !x.hasSeriesLink)) return unverified('a film lacks a series link');
	const ordinals = features.map((x) => x.ordinal);
	if (ordinals.some((o) => o === null)) return unverified('ordinals are missing');
	if (!isContiguous(ordinals as number[])) return unverified('ordinals have a gap or repeat');
	// A date tie is broken by ordinal so same-day releases are not called conflicts.
	const inRelease = [...features].sort(
		(a, b) => byDate(a, b) || (a.ordinal as number) - (b.ordinal as number)
	);
	if (inRelease.some((x, i) => x.ordinal !== i + 1))
		return unverified('ordinals disagree with release order');
	return {
		verified: true,
		steps: inRelease.map((x) => ({ film: x.qid, ordinal: x.ordinal as number, source: 'wikidata' }))
	};
}
