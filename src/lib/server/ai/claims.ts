// What a model may say about a film that the catalog cannot show. A reply or a reason that says a film is less violent, free of the
// supernatural, has a twist, or carries a rating the catalog does not hold is rejected here, and the model is asked again.
import { MILDER_BASIS } from '../discover/concepts';
import type { Candidate } from './companion';

/** Claims the retrieval actually checked for this request. */
export interface Verified {
	milder: boolean;
	noSupernatural: boolean;
	twist: boolean;
}

/** The verified claims in words, for the model's prompt. */
export const verifiedLines = (v: Verified): string[] => [
	...(v.milder ? [`less violent: ${MILDER_BASIS}`] : []),
	...(v.noSupernatural ? ['no supernatural: no supernatural tags or description on TMDB'] : []),
	...(v.twist ? ['plot twist: tagged with a plot twist or twist ending on TMDB'] : [])
];

const CLAIMS: { key: keyof Verified; name: string; re: RegExp }[] = [
	{
		key: 'milder',
		name: 'less violent',
		re: /\b(?:less|mildly|milder|tamer|toned[- ]down|non-?violent|bloodless|gore[- ]free|family[- ]friendly|gentle|not (?:too |very |that |overly )?(?:violent|graphic|gory|bloody|scary|intense)|(?:no|without|free of|light on|low on) (?:any |the )?(?:violence|gore|blood))\b/i
	},
	{
		key: 'noSupernatural',
		name: 'free of the supernatural',
		re: /\b(?:non-?supernatural|ghost-?free|no (?:ghosts?|supernatural|demons?|paranormal|monsters?)|(?:without|free of) (?:any |the )?(?:ghosts?|supernatural|demons?|paranormal))\b/i
	},
	{
		key: 'twist',
		name: 'has a twist',
		re: /\b(?:plot[- ]twists?|twist(?:s|ed)?(?: ending)?|surprise ending|shocking (?:ending|reveal)|mind-?bending)\b/i
	}
];

const SCORE = /(\d{1,2}(?:\.\d)?)\s*(?:\/|out of)\s*10\b/gi;
const OTHER_SOURCE = /\b(?:imdb|rotten tomatoes|metacritic|letterboxd)\b/i;

/** Errors for one piece of model text; empty when every claim in it is backed. */
export function claimErrors(
	text: string,
	v: Verified,
	userText: string,
	cands: Pick<Candidate, 'rating'>[]
): string[] {
	const errs: string[] = [];
	for (const c of CLAIMS)
		if (!v[c.key] && c.re.test(text))
			errs.push(`"${c.name}" is not verified by CATALOG; remove it`);
	if (OTHER_SOURCE.test(text) && !OTHER_SOURCE.test(userText))
		errs.push('ratings come from TMDB only; never name another rating site');
	const known = cands.flatMap((c) => (c.rating ? [c.rating.score] : []));
	for (const m of text.matchAll(SCORE)) {
		const n = Number(m[1]);
		if (!known.some((k) => Math.abs(k - n) < 0.06))
			errs.push(`rating ${m[1]}/10 is not in CATALOG; quote only the given rating`);
	}
	return errs;
}
