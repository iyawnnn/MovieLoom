// What a message says about films or television: which of the two is wanted, and the limits only a show has (seasons,
// episodes, a finished run). Read before the film vocabulary, and the words are cut or put in terms it knows ("K-drama" is a
// Korean drama), so "season" or "teleserye" never becomes a search word. Vocabulary only; no film data.
import type { MediaScope } from '../../types';
import { titleRequest } from './cues';

export interface ShowLimits {
	/** Films, shows, or both by name. Absent: nothing said. */
	medium?: MediaScope;
	minSeasons?: number;
	maxSeasons?: number;
	minEpisodes?: number;
	maxEpisodes?: number;
	/** Minutes for the whole show; only a comparison sets them (length.ts). */
	minTotal?: number;
	maxTotal?: number;
	/** A miniseries or limited series. */
	mini?: boolean;
	/** True: the run is over. False: still going. */
	ended?: boolean;
}

const NUMBERS = 'one two three four five six seven eight nine ten'.split(' ');
const N = `(\\d{1,3}|${NUMBERS.join('|')}|a single|single)`;
const num = (s: string) => Number(s) || Math.max(1, NUMBERS.indexOf(s) + 1);

/** Kinds of television with a plainer name the parser knows. */
const TV_WORDS: [RegExp, string][] = [
	[/\bk[- ]?dramas?\b/gi, 'korean drama'],
	[/\bj[- ]?dramas?\b/gi, 'japanese drama'],
	[/\bc[- ]?dramas?\b/gi, 'chinese drama'],
	[/\b(?:teleseryes?|pinoy (?:tele)?serye)\b/gi, 'filipino'],
	[/\btelenovelas?\b/gi, 'spanish'],
	[/\bsit-?coms?\b/gi, 'comedy'],
	[/\bdocu-?series\b/gi, 'documentary'],
	[/\bsoap operas?\b/gi, 'drama']
];
const MINI = /\b(?:mini[- ]?series|limited series)\b/gi;

const FILM = /\b(?:movies?|films?|flicks?|pelikula(?:ng)?|tv movies?)\b/i;
const SHOW =
	/\b(?:tv|television|shows|serye(?:ng)?|episodes?|seasons)\b(?! (?:movies?|films?)\b)|(?<!\b(?:film|movie|films|movies) )\bseries\b/i;
/** "a good show" and "show about …" are nouns; "show me", "can you show" is the verb. */
const SHOW_NOUN =
	/(?<!^\W*)(?<!\b(?:please|pls|can|could|would|will|you|to|just|then|now|also|and|dont|don't|not) )\bshow\b(?! (?:me|us)\b)|^\W*show (?=(?:about|where|set in)\b)/i;
const LIKE = /\b(?:like|similar to|parang|(?:ka)?tulad ng|gaya ng|such as|in the style of)\b/i;

const said = (s: string): MediaScope | undefined => {
	const film = FILM.test(s);
	const show = SHOW.test(s) || SHOW_NOUN.test(s);
	return film && show ? 'all' : film ? 'film' : show ? 'show' : undefined;
};

/** `shows`: television is already chosen, so "ones that have ended" is about a run. */
export function readMedium(raw: string, shows = false): ShowLimits & { text: string } {
	const o: ShowLimits = {};
	let text = raw;
	let tv = false;
	/** Runs `use` on the first match and takes every match out of the text. */
	const take = (re: RegExp, use: (m: RegExpMatchArray) => void, put = ' ') => {
		const m = text.match(new RegExp(re.source, 'i'));
		if (!m) return;
		use(m);
		text = text.replace(new RegExp(re.source, 'gi'), put);
	};
	// A title after "like" is not a description: "like The Morning Show" says nothing about what is wanted.
	const similar = titleRequest(raw).similar;
	const cut = similar ? raw.search(LIKE) : -1;
	const but = /\b(?:but|only|except)\b.*$/i.exec(raw)?.[0] ?? '';
	const words = cut >= 0 ? `${raw.slice(0, cut)} | ${but}` : similar ? but : raw;
	o.medium = said(words);
	if (cut < 0 || cut > 0)
		for (const [re, plain] of TV_WORDS)
			if (words.match(re)) {
				tv = true;
				text = text.replace(re, plain);
			}
	if (words.match(MINI)) {
		tv = o.mini = true;
		text = text.replace(MINI, 'series');
	}

	const seasons = (lo?: number, hi?: number) => {
		tv = true;
		if (lo !== undefined) o.minSeasons = lo;
		if (hi !== undefined) o.maxSeasons = hi;
	};
	take(new RegExp(`\\b(?:under|below|less than|fewer than) ${N} seasons?\\b`), (m) =>
		seasons(undefined, Math.max(1, num(m[1].toLowerCase()) - 1))
	);
	take(new RegExp(`\\b(?:over|more than) ${N} seasons?\\b`), (m) =>
		seasons(num(m[1].toLowerCase()) + 1)
	);
	take(
		new RegExp(
			`\\b(?:at most|up to|no more than|maximum(?: of)?|max) ${N} seasons?\\b|\\b${N} seasons? (?:or|and) (?:less|fewer|under)\\b`
		),
		(m) => seasons(undefined, num((m[1] ?? m[2]).toLowerCase()))
	);
	take(
		new RegExp(
			`\\b(?:at least|minimum(?: of)?) ${N} seasons?\\b|\\b(\\d{1,2})\\+ seasons\\b|\\b${N} (?:seasons )?or more(?: seasons)?\\b`
		),
		(m) => seasons(num((m[1] ?? m[2] ?? m[3]).toLowerCase()))
	);
	take(new RegExp(`\\b(?:with )?(?:only |just )?${N}[- ]seasons?(?: long)?\\b`), (m) => {
		const n = num(m[1].toLowerCase());
		seasons(n, n);
	});
	take(/\b(?:many|lots of|a lot of|several) seasons\b|\blong[- ]running\b/, () => seasons(5));
	take(/\bshort (?=(?:tv |television )?(?:series|shows?)\b)/, () => seasons(undefined, 2), '');
	take(
		new RegExp(
			`\\b(?:under|below|less than|fewer than|at most|up to|no more than) ${N} episodes?\\b|\\b${N} episodes? or (?:less|fewer)\\b`
		),
		(m) => {
			tv = true;
			o.maxEpisodes =
				num((m[1] ?? m[2]).toLowerCase()) - (/^(?:under|below|less|fewer)/i.test(m[0]) ? 1 : 0);
		}
	);
	// An episode's length is the runtime the parser already reads; only its television spellings are put in those words.
	take(
		/\b(\d{2})[- ]?(?:min(?:ute)?s?)[- ](?:long )?episodes?\b/,
		() => (tv = true),
		'under $1 minutes'
	);
	take(/\b(?:half[- ]hour|short episodes?)\b/, () => (tv = true), 'under 35 minutes');
	const run = shows || o.medium === 'show' || tv;
	if (run) {
		take(
			/\b(?:finished|completed?|ended|concluded|already over|tapos na)\b/,
			() => (o.ended = true)
		);
		take(/\b(?:still (?:running|airing|on)|ongoing|currently airing)\b/, () => (o.ended = false));
	}
	if (tv && o.medium !== 'all') o.medium = 'show';
	// Anime on television is Japanese animation; as a film request the word keeps its wider reading.
	if (o.medium === 'show') text = text.replace(/\banime\b/i, 'japanese anime');
	return { ...o, text: text.replace(/\s+/g, ' ').trim() };
}
