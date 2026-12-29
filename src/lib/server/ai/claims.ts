// What a model may say about a film that the catalog cannot show. A reply or a reason that says a film is less violent, free of the
// supernatural, has a twist, or carries a rating the catalog does not hold is rejected here, and the model is asked again.
import { MILDER_BASIS } from '../discover/concepts';
import { contentWords, genreStems, parseQuery } from '../reco/parse';
import type { Candidate } from './companion';

/** Claims the retrieval actually checked for this request. */
export interface Verified {
	milder: boolean;
	noSupernatural: boolean;
	twist: boolean;
	/** A country, region or language was asked for and every title was filtered by it. */
	origin?: boolean;
	/** A limit on running time, seasons or episodes was applied. */
	length?: boolean;
	/** Only shows whose run is over were kept. */
	ended?: boolean;
	/** The people or characters asked for: every title has them in its credits. */
	names?: string;
}

/** The verified claims in words, for the model's prompt. */
export const verifiedLines = (v: Verified): string[] => [
	...(v.milder ? [`less violent: ${MILDER_BASIS}`] : []),
	...(v.noSupernatural ? ['no supernatural: no supernatural tags or description on TMDB'] : []),
	...(v.origin ? ['the country or language asked for'] : []),
	...(v.length ? ['the length asked for'] : []),
	...(v.names ? [`every title has ${v.names} in its credits`] : []),
	...(v.ended ? ['every show has ended'] : []),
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
	},
	{
		key: 'origin',
		name: 'from that country or region',
		re: /\b(?:nordic|scandinavian|korean|japanese|filipino|pinoy|french|spanish|british|danish|swedish|norwegian|icelandic|german|italian|chinese|thai|turkish|indian)\b/i
	},
	{
		key: 'length',
		name: 'short',
		re: /\b(?:shorter|short (?:runs?|runtimes?|series|shows?|films?|movies?|seasons?|episodes?|watch)|quick watch|under \d+|limited series)\b/i
	},
	{
		key: 'ended',
		name: 'a finished run',
		re: /\b(?:completed (?:series|shows?|runs?)|(?:have|has) (?:all )?(?:already )?(?:ended|finished|concluded)|finished (?:series|shows?|runs?))\b/i
	}
];

const SCORE = /(\d{1,2}(?:\.\d)?)\s*(?:\/|out of)\s*10\b/gi;
const OTHER_SOURCE = /\b(?:imdb|rotten tomatoes|metacritic|letterboxd)\b/i;

/** Errors for one piece of model text; empty when every claim in it is backed. */
export function claimErrors(
	text: string,
	v: Verified,
	userText: string,
	cands: Partial<Pick<Candidate, 'rating' | 'about' | 'genres' | 'themes' | 'mini'>>[]
): string[] {
	const errs: string[] = [];
	// A nationality or a miniseries that a row itself states is not an invention.
	const rows = cands
		.map((c) =>
			[c.about, ...(c.genres ?? []), ...(c.themes ?? []), c.mini ? 'limited series' : ''].join(' ')
		)
		.join(' ')
		.toLowerCase();
	const stated = (c: (typeof CLAIMS)[number], said: string) =>
		(c.key === 'origin' || c.key === 'length') && rows.includes(said.toLowerCase());
	for (const c of CLAIMS) {
		const m = v[c.key] ? null : c.re.exec(text);
		if (m && !stated(c, m[0])) errs.push(`"${c.name}" is not verified by CATALOG; remove it`);
	}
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

/** Genres a sentence can only mean as genres ("a family torn apart" and "a war of words" are not). */
const PLAIN = new Set(
	'crime,horror,comedy,romance,thriller,mystery,fantasy,science fiction,superhero,animated,documentary'.split(
		','
	)
);
/** Words for talking about a list, true of any. */
const TALK =
	/^(?:shar|theme|genre|element|focus|explor|featur|offer|follow|tale|intens|tens|dark|grip|compell|close|match|fit|each|here|relat|movieloom|catalog)/;
/**
 * Whether a sentence describes the picks by what they do not show: a genre fewer than half of them have, a theme said to be shared
 * that one of them has, or a word of an earlier
 * reply that none of them carries (seen live: superhero shows introduced as crime and drugs, the subject of the answer before).
 */
export function notShown(
	sentence: string,
	picks: Partial<Pick<Candidate, 'title' | 'about' | 'genres' | 'themes'>>[],
	before: string[],
	/** What was asked, and the title compared to: a reply may name both. */
	asked: string
): boolean {
	const rows = picks.map((c) =>
		[c.title, c.about, ...(c.genres ?? []), ...(c.themes ?? [])].join(' ').toLowerCase()
	);
	const having = (stems: string[]) =>
		rows.filter((r) => stems.some((x) => r.includes(x.toLowerCase()))).length;
	const genres = parseQuery(sentence).genres.filter((g) => PLAIN.has(g));
	if (genres.some((g) => having(genreStems(g)) * 2 < picks.length)) return true;
	const line = sentence.toLowerCase();
	const lone = (tag: string) => line.includes(tag.toLowerCase()) && having([tag]) < 2;
	if (/\b(?:shar\w+|common)\b/.test(line) && picks.length > 2)
		if (picks.some((c) => c.themes?.some(lone))) return true;
	const known = contentWords(asked);
	const earlier = new Set(before.flatMap(contentWords).filter((w) => !known.includes(w)));
	return contentWords(sentence).some(
		(w) => earlier.has(w) && !TALK.test(w) && !having([w.slice(0, 5)])
	);
}
