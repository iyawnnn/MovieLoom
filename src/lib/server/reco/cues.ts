// Finds the film a request names ("movies like X", "parang X", "interested in X") in English, Tagalog and Taglish.
// Vocabulary and string handling only: no film data lives here. Pure, so it is unit-tested without a database.

export interface Token {
	/** The word as typed. */
	raw: string;
	/** Lower-case, accents removed: what is compared. */
	n: string;
	start: number;
	end: number;
}

export const fold = (s: string): string =>
	String(s || '')
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase();

export function tokenize(text: string): Token[] {
	return [...text.matchAll(/[\p{L}\p{N}][\p{L}\p{N}'\u2019-]*/gu)].map((m) => ({
		raw: m[0],
		n: fold(m[0]).replace(/['\u2019]/g, ''),
		start: m.index,
		end: m.index + m[0].length
	}));
}

/** Edit distance with adjacent swaps counted once, stopping early above `max`. */
export function editDistance(a: string, b: string, max = 2): number {
	if (Math.abs(a.length - b.length) > max) return max + 1;
	const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i]);
	for (let j = 1; j <= b.length; j++) d[0][j] = j;
	for (let i = 1; i <= a.length; i++)
		for (let j = 1; j <= b.length; j++) {
			d[i][j] = Math.min(
				d[i - 1][j] + 1,
				d[i][j - 1] + 1,
				d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
			);
			if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
				d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
		}
	return d[a.length][b.length];
}

/**
 * A typo of an English vocabulary word. Same first letter, at least five letters, one edit (two from nine letters):
 * "horor" is "horror" but "prime" is not "crime" and "night" is not "fight".
 */
export function typoOf(word: string, vocab: string): boolean {
	if (word === vocab) return true;
	if (vocab.length < 5 || word.length < 4 || word[0] !== vocab[0]) return false;
	return editDistance(word, vocab, vocab.length >= 9 ? 2 : 1) <= (vocab.length >= 9 ? 2 : 1);
}

// "like" alone is left out on purpose: "I like scary movies" is a genre request, not a title.
const CUES: string[][] = [
	['similar', 'to'],
	['similar', 'movies', 'to'],
	['similar', 'movie', 'to'],
	['similar', 'films', 'to'],
	['similar', 'film', 'to'],
	['something', 'like'],
	['anything', 'like'],
	['stuff', 'like'],
	['more', 'like'],
	['movies', 'like'],
	['movie', 'like'],
	['films', 'like'],
	['film', 'like'],
	['shows', 'like'],
	['show', 'like'],
	['series', 'like'],
	['miniseries', 'like'],
	['drama', 'like'],
	['dramas', 'like'],
	['anime', 'like'],
	['similar', 'shows', 'to'],
	['similar', 'show', 'to'],
	['similar', 'series', 'to'],
	['are', 'like'],
	['is', 'like'],
	['such', 'as'],
	['same', 'vibe', 'as'],
	['same', 'vibes', 'as'],
	['fans', 'of'],
	['if', 'i', 'liked'],
	['if', 'i', 'loved'],
	['if', 'you', 'liked'],
	['as', 'good', 'as'],
	['in', 'the', 'style', 'of'],
	['along', 'the', 'lines', 'of'],
	// Tagalog and Taglish
	['parang'],
	['tulad', 'ng'],
	['katulad', 'ng'],
	['kagaya', 'ng'],
	['gaya', 'ng'],
	['kapareho', 'ng'],
	['kahawig', 'ng'],
	['kamukha', 'ng'],
	['kasing', 'ganda', 'ng']
];

/** Words that end a title in a sentence ("... Shutter Island po, ano ang suggest mo?"). Only trimmed from the end. */
const FILLER = new Set(
	`po ba naman lang din rin kasi sana pls plz please thanks thank salamat ano what which any anything
	 suggestions suggestion suggest recommend recommendations recommendation recs mo ko you me us tayo
	 pwede puwede can could would do does is are also too again then so`.split(/\s+/)
);

/** Words that usually start a new clause once a title is under way. */
const CLAUSE = new Set(
	`what which because but pero then so please pls po ba ano anong paki pakisuggest thanks salamat can could would
	 do does you tell give show any anything recommend suggest`.split(/\s+/)
);

const MAX_TITLE_WORDS = 8;
const MAX_TITLE_CHARS = 80;

const QUOTED = /"([^"]{2,})"|\u201c([^\u201d]{2,})\u201d/;

/** Index in `tokens` after the first cue phrase, or -1. The earliest cue wins, the longest phrase at that place. */
function afterCue(tokens: Token[]): number {
	for (let i = 0; i < tokens.length; i++) {
		let best = 0;
		for (const cue of CUES) {
			if (i + cue.length > tokens.length || cue.length <= best) continue;
			if (
				cue.every((w, k) => tokens[i + k].n === w || (w.length >= 5 && typoOf(tokens[i + k].n, w)))
			)
				best = cue.length;
		}
		if (best) return i + best;
	}
	// "something Filipino like <title>": one descriptive word may sit between the noun and "like"; a pronoun there
	// ("movies I like") makes it a taste statement instead.
	for (let i = 0; i + 2 < tokens.length - 1; i++)
		if (GAP_NOUN.has(tokens[i].n) && tokens[i + 2].n === 'like' && !GAP_STOP.has(tokens[i + 1].n))
			return i + 3;
	return -1;
}
const GAP_NOUN = new Set(
	'something anything stuff movie movies film films show shows series'.split(' ')
);
const GAP_STOP = new Set([
	'i',
	'you',
	'we',
	'they',
	'people',
	'he',
	'she',
	'ko',
	'mo',
	'natin',
	'to',
	'that',
	'which',
	'who'
]);

export interface TitleRequest {
	/** What the request names, cleaned of trailing chatter. For a plain request it is the whole text. */
	query: string;
	/** True only for a "like X" request: X is then the anchor of the recommendation. */
	similar: boolean;
	/**
	 * Shorter or longer readings of the same words, best first ("Shutter Island po ano" gives "Shutter Island po",
	 * then "Shutter Island"). The caller tries them against the catalog; only `query` is ever sent outside.
	 */
	variants: string[];
}

const clip = (s: string) => s.slice(0, MAX_TITLE_CHARS).trim();

/** Cut at the first sentence mark, then drop trailing filler words. */
function trim(tail: string): string {
	const cut = tail.split(/[,;:?!.]|\s[-\u2013\u2014]\s|\(|\)/)[0];
	const t = tokenize(cut);
	let end = t.length;
	while (end > 1 && FILLER.has(t[end - 1].n)) end--;
	return clip(
		t
			.slice(0, Math.min(end, MAX_TITLE_WORDS))
			.map((x) => x.raw)
			.join(' ')
	);
}

/** Readings of a cue tail: the sentence-cut one first, then the same cut again at the first clause word. */
function variantsOf(tail: string): string[] {
	const first = trim(tail);
	// "Prisoners or Zodiac", "Parasite and Knives Out": each named film is a reading too (the catalog decides which is a title).
	const names = first
		.split(/\s+(?:and|or|at|o|saka)\s+|,\s*/i)
		.map((x) => x.trim())
		.filter((x) => x.length >= 2);
	const t = tokenize(first);
	const out = [first];
	// A clause word after at least one title word ("Interstellar what do you recommend"): keep what comes before it.
	const at = t.findIndex((x, i) => i >= 1 && CLAUSE.has(x.n));
	if (at >= 1)
		out.push(
			clip(
				t
					.slice(0, at)
					.map((x) => x.raw)
					.join(' ')
			)
		);
	return [...new Set([...out, ...(names.length > 1 ? names : [])].filter((v) => v.length >= 2))];
}

/** "I loved X": a taste statement about a named film is a request for films like it. */
const TASTE =
	/\b(?:i|we)(?:'ve| have)?\s+(?:really\s+|absolutely\s+|totally\s+)?(?:loved|love|liked|enjoyed|adored)\s+/i;

/** The part of a sentence that names a film: a quoted span, else what follows "similar to" and friends. */
export function titleRequest(text: string): TitleRequest {
	const taste = TASTE.exec(text);
	if (taste && !QUOTED.test(text) && afterCue(tokenize(text)) < 0) {
		const variants = variantsOf(text.slice(taste.index + taste[0].length));
		if (variants.length) return { query: variants[0], similar: true, variants };
	}
	const tokens = tokenize(text);
	const cueAt = afterCue(tokens);
	const similar = cueAt >= 0;
	const quoted = QUOTED.exec(text);
	if (quoted) {
		const q = (quoted[1] ?? quoted[2]).trim();
		return { query: q, similar, variants: [q] };
	}
	if (similar && cueAt < tokens.length) {
		const variants = variantsOf(text.slice(tokens[cueAt].start));
		if (variants.length) return { query: variants[0], similar, variants };
	}
	// "a scary movie called Borf Gang": the title follows the naming word, and title search no longer matches whole sentences.
	const named = /\b(?:called|named|titled)\s+(.+)$/i.exec(text);
	if (named) {
		const variants = variantsOf(named[1]);
		if (variants.length) return { query: variants[0], similar: false, variants };
	}
	return { query: text, similar: false, variants: [text] };
}
