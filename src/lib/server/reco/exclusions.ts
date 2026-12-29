// What the viewer ruled out, read from free text ("without ghosts, demons, or supernatural elements"). Vocabulary only:
// no film data lives here. An exclusion is a hard constraint: it is never read as something wanted, and a film passes it
// only on evidence (see EVIDENCE), not because its labels are silent.

/** Word stems that name a concept a viewer can rule out. A word that starts with a stem belongs to the concept. */
export const CONCEPT_WORDS: Record<string, string[]> = {
	supernatural: [
		'ghost',
		'demon',
		'devil',
		'satan',
		'possess',
		'haunt',
		'paranormal',
		'supernatural',
		'occult',
		'spirit',
		'witch',
		'curse',
		'exorcis',
		'vampir',
		'werewol',
		'zombi',
		'undead',
		'poltergeist',
		'multo',
		'aswang',
		'engkanto',
		'kapre',
		'mumm',
		'afterlife',
		'resurrect',
		'reincarnat',
		'sorcer',
		'wizard',
		'magic',
		'phantom',
		'apparition',
		'specter',
		'spectre',
		'ghoul',
		'lycanthrop',
		'banshee',
		'unearthly',
		'otherworld'
	],
	// "Not about World War 2" rules out the war a film is set in, not the war genre: see WORLD_WARS below.
	wwtwo: [
		'wwtwo',
		'wwii',
		'world war ii',
		'second world war',
		'nazi',
		'holocaust',
		'third reich',
		'1939',
		'1945'
	],
	wwone: ['wwone', 'wwi', 'world war i', 'first world war', 'great war', '1914', '1918'],
	parody: ['parod', 'spoof', 'slapstick', 'farce', 'lampoon', 'send-up'],
	// Real cases, not the crime genre. More evidence for it is in trueCrime() (discover/concepts.ts).
	'true crime': ['truecrime', 'true crime', 'true-crime'],
	aliens: ['alien', 'extraterrest', 'ufo', 'martian', 'invader'],
	robots: ['robot', 'android', 'cyborg', 'artificial intelligence', 'droid', 'autobot', 'mecha'],
	gore: ['gore', 'gory', 'splatter', 'bloody', 'bloodbath', 'torture', 'graphic', 'mutilat'],
	violence: ['violen', 'violent', 'brutal', 'fighting', 'shootout', 'bloodshed']
};

/** Extra words searched for in a title or lead when a concept is ruled out (beyond the words that name it). */
export const CONCEPT_SCAN: Record<string, string[]> = {
	violence: [
		'murder',
		'massacre',
		'assassin',
		'killer',
		'gangster',
		'gang',
		'warfare',
		'combat',
		'shoot',
		'kill'
	]
};

/** Genre-label fragments (case-insensitive) that say a film carries a concept. */
export const CONCEPT_LABELS: Record<string, string[]> = {
	supernatural: [
		'supernatural',
		'ghost',
		'paranormal',
		'haunt',
		'occult',
		'demon',
		'vampire',
		'werewolf',
		'zombie',
		'witch',
		'folk horror',
		'religious horror',
		'possession',
		'exorcis'
	],
	wwtwo: ['world war ii'],
	wwone: ['world war i'],
	parody: ['parody', 'spoof', 'slapstick', 'farce'],
	'true crime': ['true crime'],
	aliens: ['alien invasion', 'alien'],
	robots: ['robot', 'android', 'cyborg'],
	gore: ['splatter', 'gore', 'torture', 'body horror', 'extreme'],
	violence: [
		'splatter',
		'gore',
		'torture',
		'slasher',
		'action film',
		'war film',
		'war drama',
		'martial arts',
		'gangster',
		'revenge',
		'vigilante',
		'crime thriller',
		'shooter'
	]
};

/**
 * "Horror" is the loosest label in the catalog (it sits on dramas and thrillers too), so a horror request that also rules
 * something out needs positive evidence: a more specific label. A film whose labels say only "horror film" is not shown.
 */
export const EVIDENCE: Record<string, string[]> = {
	horror: [
		'slasher',
		'psychological horror',
		'body horror',
		'natural horror',
		'science fiction horror',
		'survival',
		'monster',
		'creature',
		'serial killer',
		'found footage',
		'home invasion',
		'giallo',
		'comedy horror'
	]
};

const CUE =
	/\b(?:(?:isn't|aren't|doesn't|does not|is not|are not) (?:about|having|involving|including|featuring|with)|(?:don't|do not|doesn't|does not|didn't|did not) (?:want|include|have|star|stars|feature|features|show|contain|contains|involve|involves|need|like)|without|nothing(?: with)?|none of the|excluding|exclude|except(?: for)?|avoid(?:ing)?|minus|skip|other than|apart from|free (?:of|from)|ayaw ko ng|ayoko ng|walang|huwag|wag|hindi(?= (?:masyado|sobra|gaano|naman|naka|nakaka|pang|horror|scary|comedy|romance|drama|violent))|non|no|not)\b/g;
// Where a list of exclusions ends: punctuation that closes a clause, another cue, or the start of a new request.
const STOP =
	/[.;!?\n]|,\s*(?:just|only|instead|rather|simply|purely)\b|\b(?:but|pero|though|however|i|i'd|i'm|something|anything|give|show|recommend|suggest|find|tell|please|only|also|with|that)\b/;
// "not too scary" and "not very long" set an intensity, they do not rule a thing out.
const INTENSITY = new Set([
	'too',
	'very',
	'so',
	'overly',
	'really',
	'quite',
	'much',
	'that',
	'masyado',
	'masyadong',
	'sobrang',
	'gaanong'
]);
// "nothing longer than 100 minutes", "no older than 1990": a limit, left for the date and runtime reader.
const LIMIT =
	/^\s*(?:longer|shorter|more|less|over|under|older|newer|before|after|earlier|later|above|below|than|at least|at most|up to)\b/;
const FILLER = new Set(
	'ones those these story stories show shows series stuff a an the of or and nor in to me my it is are be for on at by as from all any kind type sort of element elements stuff things thing scene scenes content movie movies film films watched seen yet already ever before again one more other others'.split(
		' '
	)
);

export interface Exclusions {
	/** The text with the excluded phrases removed, so they can never be read as wanted. */
	rest: string;
	/** Words the viewer ruled out, as written (lower case). */
	words: string[];
	/** Concept keys ("supernatural", "gore") reached through CONCEPT_WORDS. */
	concepts: string[];
	/** Other content words ("batman", "clowns"): matched against titles and series names only. */
	terms: string[];
	/** "not too scary": the viewer wants it milder, which is not a ruled-out genre. */
	milder: boolean;
}

// Which world war is named is an exclusion on its own ("war movies that are not about World War 2"): one token each, so
// the word "war" is never read as the genre being ruled out.
const WORLD_WAR_II = /\b(?:world war (?:ii|2|two)|second world war|ww ?(?:ii|2)|wwii)\b/g;
const WORLD_WAR_I = /\b(?:world war (?:i|1|one)|first world war|ww ?(?:i|1)|wwi)\b/g;

// Two or more capitalised words ("Hugh Grant", "Walt Disney") are one name, checked whole against credits and leads.
const NAME = /[A-Z][\p{L}'.-]*(?:\s+[A-Z][\p{L}'.-]*)+/gu;

/** Split a request into what it rules out and what is left to read as a request. */
export function extractExclusions(raw: string): Exclusions {
	const clean = raw.replace(/[\u2019\u2018]/g, "'");
	const lower = clean.toLowerCase();
	const text = lower.replace(WORLD_WAR_II, 'wwtwo').replace(WORLD_WAR_I, 'wwone');
	// Capitals can be read only while both strings still line up (a world-war phrase shortens `text`).
	const aligned = lower.length === text.length;
	const names: string[] = [];
	const words: string[] = [];
	let rest = '';
	let milder = false;
	let at = 0;
	CUE.lastIndex = 0;
	let m: RegExpExecArray | null;
	while ((m = CUE.exec(text))) {
		if (m.index < at) continue;
		// A title that starts with a cue ("No Country for Old Men", "Not Another Teen Movie") or sits in quotes is a name.
		const before = raw.slice(0, m.index);
		const quoted = ((before.match(/["\u201c\u201d]/g) ?? []).length & 1) === 1;
		const named =
			/^[A-Z]/.test(raw.slice(m.index)) && /^\s+[A-Z]/.test(raw.slice(m.index + m[0].length));
		if (quoted || named) continue;
		const start = m.index + m[0].length;
		const tail = text.slice(start);
		if (LIMIT.test(tail)) continue;
		const stop = tail.search(new RegExp(`${STOP.source}|${CUE.source}`));
		const span = stop === -1 ? tail : tail.slice(0, stop);
		if (aligned)
			for (const n of clean.slice(start, start + span.length).match(NAME) ?? [])
				names.push(n.toLowerCase());
		const list =
			(names.length
				? span.replace(
						new RegExp(names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g'),
						' '
					)
				: span
			)
				.replace(/\btrue[- ]crimes?\b/g, 'truecrime')
				.match(/[a-z']+/g) ?? [];
		const lead = list.find((w) => !FILLER.has(w) || INTENSITY.has(w));
		if (!list.length || (lead && INTENSITY.has(lead))) {
			// "not too scary": keep the words, remember the wish.
			if (lead && INTENSITY.has(lead) && list.length > 1) milder = true;
			continue;
		}
		rest += text.slice(at, m.index) + ' ';
		words.push(...list.filter((w) => w.length >= 3 && !FILLER.has(w)));
		at = start + span.length;
		CUE.lastIndex = at;
	}
	rest += text.slice(at);
	const concepts = new Set<string>();
	const terms = new Set<string>(names);
	for (const w of words) {
		const key = Object.keys(CONCEPT_WORDS).find((k) =>
			CONCEPT_WORDS[k].some((s) => w.startsWith(s))
		);
		if (key) concepts.add(key);
		else terms.add(w);
	}
	return {
		rest: rest.replace(/\s+/g, ' ').trim(),
		words,
		concepts: [...concepts],
		terms: [...terms],
		milder
	};
}
