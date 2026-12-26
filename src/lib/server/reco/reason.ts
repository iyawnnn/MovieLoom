// The one-line reason shown under a pick, built from evidence the catalog holds: what matched the request (a TMDB tag, an age
// rating) and the provider's audience score with its vote count. Never prose from the model, never a plot detail, so it
// cannot spoil a film or claim more than the data shows.
import type { FilmSummary } from '../../types';
import { CONCEPTS, MILDER_BASIS } from '../discover/concepts';

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

/** "7.4/10 on TMDB from 12K votes", or null when the provider has no usable score. */
export const ratingText = (r: FilmSummary['rating']) =>
	r ? `${r.score.toFixed(1)}/10 on ${r.source} from ${compact.format(r.votes)} votes` : null;

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export interface ReasonFacts {
	/** What retrieval said first: "Like X: ...", "Part of Y", "Genres: ...". */
	basis?: string;
	/** Concepts the request asked for and the film passed as a rule. */
	concepts: string[];
	/** The age-rating/violence rule was applied to this film (not relaxed). */
	milder: boolean;
	/** The request excluded the supernatural and TMDB's description of this film mentions none. */
	noSupernatural: boolean;
}

export function evidenceReason(s: FilmSummary, f: ReasonFacts): string {
	const parts: string[] = [];
	for (const id of f.concepts) {
		const c = CONCEPTS[id];
		if (c) parts.push(c.id === 'non_supernatural_horror' && !s.rating ? '' : sentence(c.basis));
	}
	if (f.milder) parts.push(sentence(MILDER_BASIS));
	if (f.noSupernatural && s.rating && !f.concepts.includes('non_supernatural_horror'))
		parts.push('No supernatural tags or description on TMDB');
	const rated = ratingText(s.rating);
	if (rated) parts.push(rated);
	const evidence = parts.filter(Boolean);
	// "Genres: ..." says what the card already shows; it stays only when it is all there is to say.
	const specific = f.basis && !/^Genres: /.test(f.basis) ? f.basis : '';
	if (!evidence.length) return f.basis ?? '';
	return [specific, ...evidence].filter(Boolean).join('. ');
}
