// Where a request names a title to be "like", before anything else is read from it. Every run of words after a cue is a possible
// title ("lost in translation", "Dark"); the catalog decides which one is real (ai/retrieve.ts). Reading the title first is what
// keeps its words from being taken for a genre, a twist or a topic. Pure: no film data lives here.
import { norm } from '../ingest/match';
import { tokenize, type Token } from './cues';

export interface Span {
	/** Normalised the way films.title_keys is. */
	key: string;
	/** The words as written, without the cue. */
	title: string;
	/** What to cut out of the request when this is the title: the cue, the title and any year after it. */
	start: number;
	end: number;
	words: number;
	/** The year written after it ("Dune 2021"). */
	year: number | null;
	/** "the show X", "the movie X". */
	kind: 'film' | 'show' | null;
}

// "like" is a comparison unless someone is doing the liking ("I like dark comedies", "I feel like watching").
const CUE = new RegExp(
	[
		String.raw`similar (?:\p{L}+ )?to`,
		String.raw`(?<!\b(?:i|i'd|id|you|we|they|would|really|also|people|feel|don't|dont|not) )like`,
		String.raw`(?:vibes?|feel|feeling|tone|mood|energy|spirit|style|atmosphere) (?:as|of|to)`,
		'along the lines of',
		'in the vein of',
		'reminds? me of',
		'reminiscent of',
		'such as',
		'as good as',
		// "Shorter than X", never "shorter than 90 minutes".
		String.raw`(?:shorter|longer|(?:fewer|less|more) (?:episodes?|seasons?)) than(?! (?:\S+ ){1,2}(?:minutes?|mins?|hours?|hrs?|episodes?|eps?|seasons?)\b)`,
		'fans? of',
		String.raw`(?:i|we)(?:'ve| have)? (?:just |really |absolutely |totally )*(?:loved?|liked|enjoyed|adored?|finished|binged)`,
		'just (?:finished|watched|binged)',
		'parang',
		'(?:ka)?tulad ng',
		'ka?gaya ng',
		'kapareho ng',
		'kahawig ng',
		'kamukha ng',
		String.raw`kasing \p{L}+ ng`,
		'nagustuhan ko(?: ang| yung)?'
	]
		.map((c) => String.raw`(?<![\p{L}\p{N}])(?:${c})(?![\p{L}\p{N}])`)
		.join('|'),
	'giu'
);
const LEAD = new Set(
	'a an the ang yung movie film show series tv miniseries ones something'.split(' ')
);
const PRONOUN = new Set('it that this them those these ito iyon iyan'.split(' '));
/** Words that may follow a one-word title typed in lower case: "like dark with ..." names a title, "like dark comedies" does not. */
const AFTER = new Set(
	'but with and or in only please pls for that mixed plus except without po pero na at then where'.split(
		' '
	)
);
const MAX_WORDS = 8;
const capital = (t: Token) => /^[\p{Lu}\p{N}]/u.test(t.raw);

export function titleSpans(raw: string): Span[] {
	const text = raw.replace(/[\u2018\u2019]/g, "'");
	const tokens = tokenize(text);
	const out: Span[] = [];
	const add = (from: number, to: number, cut: number, kind: Span['kind']) => {
		const [a, b] = [tokens[from], tokens[to - 1]];
		const inner = text.slice(a.start, b.end);
		if (/[;?!\n]/.test(inner)) return;
		const next = tokens[to];
		const gap = next ? text.slice(b.end, next.start) : '';
		if (to - from === 1 && !capital(a)) {
			if (PRONOUN.has(a.n)) return;
			if (
				next &&
				!/["”,.;:!?()]/.test(gap) &&
				!AFTER.has(next.n) &&
				!/^(?:19|20)\d\d$/.test(next.n)
			)
				return;
		}
		const year = next && /^(?:19|20)\d\d$/.test(next.n) ? Number(next.n) : null;
		out.push({
			key: norm(inner),
			title: inner,
			start: cut,
			end: year ? next.end : b.end,
			words: to - from,
			year,
			kind
		});
	};
	for (const m of text.matchAll(CUE)) {
		let i = tokens.findIndex((t) => t.start >= m.index + m[0].length);
		if (i < 0) i = tokens.length;
		let kind: Span['kind'] = null;
		// The article may belong to the title ("The Office"): a span may start before it as well as after.
		for (let skipped = 0; i < tokens.length && skipped < 4; skipped++, i++) {
			for (let n = Math.min(MAX_WORDS, tokens.length - i); n >= 1; n--)
				if (n > 1 || !LEAD.has(tokens[i].n)) add(i, i + n, m.index, kind);
			if (!LEAD.has(tokens[i].n)) break;
			if (/^(?:show|series|tv|miniseries)$/.test(tokens[i].n)) kind = 'show';
			if (/^(?:movie|film)$/.test(tokens[i].n)) kind = 'film';
		}
		// "Succession was great, any movies like it?": the title is the capitalised words elsewhere in the message.
		if (i >= tokens.length || PRONOUN.has(tokens[i].n))
			for (let a = 0; a < tokens.length; a++)
				for (let n = Math.min(MAX_WORDS, tokens.length - a); n >= 1; n--)
					if (capital(tokens[a]) && capital(tokens[a + n - 1]) && tokens[a].n !== 'i')
						add(a, a + n, tokens[a].start, null);
	}
	return out.filter((s) => s.key.length >= 2);
}

/** The title a request most likely means when the catalog has none of them: the longest one written like a name. */
export const likelyTitle = (raw: string): string | undefined =>
	titleSpans(raw)
		.map((s) => s.title)
		.filter(
			(t) =>
				!t.includes(',') &&
				t.split(/\s+/).every((w, i, all) => (i && i < all.length - 1) || /^[\p{Lu}\p{N}]/u.test(w))
		)
		.sort((a, b) => b.length - a.length)[0];
