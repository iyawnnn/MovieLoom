// Text -> structured filter for English, Tagalog and Taglish. Vocabulary only; no film data lives here.
import { typoOf } from './cues';
import type { ShowLimits } from './medium';
import { CONCEPT_LABELS, extractExclusions } from './exclusions';
import { CONCEPTS } from '../discover/concepts';

export interface Filter extends ShowLimits {
	genres: string[];
	origin: 'PH' | 'INTL' | null;
	/** Exclusive bounds on release year. */
	before: number | null;
	after: number | null;
	exclude: string[];
	/** Mood and subgenre words ("psychological", "slasher"): they rank films that carry a matching label, never filter. */
	themes?: string[];
	/** Release years of the previous answer, used to resolve "older" / "newer". */
	lastYears?: number[];
	/** Films (or one episode of a show) must run at most, or at least, this long. */
	maxRuntime?: number;
	minRuntime?: number;
	/** Countries of origin as the catalog spells them ("South Korea"); any one matches. */
	countries?: string[];
	/** Spoken languages as the catalog spells them ("Spanish"), for "Spanish language" or "in Korean"; any one matches. */
	languages?: string[];
	/** Genre or concept keys the viewer does not want ("without supernatural elements"). A hard constraint. */
	excludeGenres?: string[];
	/** Other words the viewer ruled out ("Batman"): films whose title or series carries one are never offered. */
	excludeTerms?: string[];
	/** What the viewer described in words ("cozy small town, heartwarming"), kept so follow-ups still rank by that meaning. */
	query?: string;
	/** "Something less scary": ease off the intensity of the previous answer. */
	milder?: boolean;
	/** "More", "five more": the previous answer's request again, minus what was already shown. */
	more?: boolean;
	/** How many films were asked for ("give me five more"). */
	count?: number;
	/** "Surprise me": open the genre, keep every constraint. */
	surprise?: boolean;
	/** Evidence concepts asked for ("plot twist", "time travel"); each is a rule over TMDB keywords and genres (discover/concepts.ts). */
	concepts?: string[];
	/** "Hidden gems", "underrated": aim away from the famous. Otherwise recognisable, well-regarded films come first. */
	obscure?: boolean;
	/** "Highly rated", "critically acclaimed": a floor on score and number of votes. */
	acclaimed?: boolean;
	/** "New releases" (six months), "recent" (three years) or "upcoming" (not yet out). */
	release?: 'new' | 'recent' | 'upcoming';
	/** The title the last answer was built around ("like X") and its id, so "less intense" still means "like X, less intense". */
	anchor?: string;
	anchorId?: string;
	/** Who the request asked for, in its own words ("featuring X"), so "newer ones" still means theirs. */
	names?: string;
	/** Titles the model read for this request and left out as not fitting: "show more" does not offer them. */
	skip?: string[];
}

// Nationality words to the catalog's country names. Vocabulary only.
const COUNTRY_WORDS: Record<string, string> = {
	korean: 'South Korea',
	japanese: 'Japan',
	french: 'France',
	indian: 'India',
	bollywood: 'India',
	chinese: 'China',
	thai: 'Thailand',
	spanish: 'Spain',
	italian: 'Italy',
	german: 'Germany',
	mexican: 'Mexico',
	british: 'United Kingdom',
	turkish: 'Turkey',
	indonesian: 'Indonesia',
	swedish: 'Sweden',
	danish: 'Denmark',
	russian: 'Russia',
	brazilian: 'Brazil',
	argentine: 'Argentina',
	iranian: 'Iran',
	taiwanese: 'Taiwan',
	vietnamese: 'Vietnam',
	australian: 'Australia',
	canadian: 'Canada',
	norwegian: 'Norway',
	finnish: 'Finland',
	icelandic: 'Iceland'
};
// One word for several countries.
const REGION_WORDS: Record<string, string[]> = {
	nordic: ['Sweden', 'Denmark', 'Norway', 'Finland', 'Iceland'],
	scandinavian: ['Sweden', 'Denmark', 'Norway']
};
const countriesOf = (w: string): string[] =>
	REGION_WORDS[w] ?? (COUNTRY_WORDS[w] ? [COUNTRY_WORDS[w]] : []);
// "<language>-language" and "in <language>" name what is spoken, which is not where the film was made.
const LANGUAGE_WORDS: Record<string, string> = {
	spanish: 'Spanish',
	french: 'French',
	japanese: 'Japanese',
	korean: 'Korean',
	hindi: 'Hindi',
	tagalog: 'Tagalog',
	filipino: 'Filipino',
	mandarin: 'Mandarin',
	cantonese: 'Cantonese',
	german: 'German',
	italian: 'Italian',
	portuguese: 'Portuguese',
	russian: 'Russian',
	thai: 'Thai',
	tamil: 'Tamil',
	turkish: 'Turkish',
	arabic: 'Arabic'
};
const LANGUAGES = new Set(Object.values(LANGUAGE_WORDS));
const LANGUAGE_RE = new RegExp(
	` (?:(${Object.keys(LANGUAGE_WORDS).join('|')}) language|in (${Object.keys(LANGUAGE_WORDS).join('|')})) `,
	'g'
);
const NUMBER_WORDS = 'one two three four'.split(' ');
// "Old romantic comedies", "classic horror": an era word followed by what is wanted. A bare "Old" is a film title.
const OLD_ERA =
	/ (?:old(?: school)?|classic|vintage|retro) (?:movies?|films?|romcoms?|comed(?:y|ies)|romantic|romance|horror|westerns?|dramas?|thrillers?|musicals?|[a-z]+ (?:movies?|films?|comed(?:y|ies))) | oldies /;
// Rewrites a spoken decade ("the 90s", "90's") as the year it starts.
const DECADE = / (\d0) ?s /;

// Keys are substrings of Wikidata genre labels ("horror" matches "horror film"). A trailing * matches a word prefix,
// so Tagalog affixed forms (nakakatakot, nakakatakutan, katatakut-takot) need one entry.
const GENRE_WORDS: Record<string, string[]> = {
	horror: [
		'horror',
		'scary',
		'creep*',
		'spooky',
		'nakakatakot*',
		'nakakakilabot*',
		'katatakut*',
		'katakut*',
		'takot',
		'multo',
		'aswang',
		'kilabot',
		'slasher',
		'ghost',
		'haunted',
		'haunting',
		'terrifying',
		'frightening',
		'scares',
		'nakakatakot*'
	],
	comedy: [
		'comedy',
		'funny',
		'hilarious',
		'komedya',
		'komedi',
		'nakakatawa*',
		'katatawanan',
		'tawa',
		'patawa',
		'laugh',
		'lighthearted',
		'feel good',
		'feelgood',
		'rom com',
		'rom coms',
		'romcom',
		'romcoms',
		'nakakatuwa*',
		'katuwa*'
	],
	romance: [
		'romance',
		'romantic',
		'love story',
		'kilig',
		'nakakakilig*',
		'pag ibig',
		'pagibig',
		'romansa',
		'romantiko',
		'hugot',
		'rom com',
		'rom coms',
		'romcom',
		'romcoms',
		'nakakakilig*',
		'kinikilig'
	],
	drama: [
		'drama',
		'madrama',
		'iyak',
		'nakakaiyak*',
		'umiiyak',
		'sad',
		'malungkot*',
		'lungkot',
		'madamdamin',
		'emosyonal',
		'tearjerker',
		'iyakan',
		'heartbreaking',
		'emotional'
	],
	action: ['action', 'aksyon', 'aksiyon', 'bakbakan', 'fight'],
	war: ['war', 'giyera', 'digmaan'],
	historical: ['history', 'historical', 'kasaysayan', 'bayani'],
	documentary: ['documentary', 'dokumentaryo', 'docu'],
	animated: ['animated', 'animation', 'animasyon', 'anime', 'cartoon'],
	// Not "thriller": that is its own genre below, so a thriller request never returns plain crime films.
	crime: ['crime', 'krimen', 'pulis', 'gangster', 'mafia'],
	thriller: [
		'thriller',
		'thrillers',
		'suspense',
		'suspenseful',
		'psychological',
		'plot twist',
		'twist',
		'twists',
		'kapanapanabik*',
		'nakakakaba*',
		'kakaba',
		'may twist'
	],
	mystery: ['mystery', 'misteryo', 'whodunit', 'detective', 'detektib', 'puzzle'],
	family: ['family', 'kids', 'pambata', 'pampamilya', 'pamilya'],
	fantasy: ['fantasy', 'pantasya', 'engkanto*'],
	adventure: ['adventure', 'pakikipagsapalaran'],
	'science fiction': ['sci fi', 'scifi', 'science fiction', 'space', 'kalawakan', 'futuristic'],
	superhero: ['superhero', 'superheroes', 'super hero'],
	musical: ['musical', 'musikal', 'kanta']
};

// Wikidata genre labels spell some ideas differently from the request word ("romantic comedy film", "animated film").
const STEMS: Record<string, string[]> = {
	romance: ['romanc', 'romanti'],
	historical: ['histor'],
	animated: ['animat'],
	documentary: ['documentar'],
	family: ['family', 'children'],
	war: ['war film', 'war drama', 'anti-war'],
	...CONCEPT_LABELS
};
/** Label fragments that a genre key matches in the catalog (case-insensitive substring). */
export const genreStems = (genre: string): string[] => STEMS[genre] ?? [genre];

// Words that sharpen a genre request. Matched against genre labels only to rank, so a word no film carries does nothing.
const THEME_WORDS: Record<string, string[]> = {
	psychological: ['psychological', 'paranoid', 'paranoia', 'baliw'],
	supernatural: ['supernatural', 'paranormal', 'ghost', 'haunted', 'multo', 'engkanto*'],
	slasher: ['slasher'],
	zombie: ['zombie', 'zombies'],
	noir: ['noir'],
	heist: ['heist'],
	dystopian: ['dystopian', 'dystopia'],
	'coming-of-age': ['coming of age'],
	romantic: ['romcom', 'rom com', 'romcoms']
};
const VOCAB: Record<string, string[]> = { ...GENRE_WORDS, ...THEME_WORDS };
const PH_WORDS = ['filipino', 'pinoy', 'pilipino', 'tagalog', 'philippine', 'local', 'atin'];
const FOREIGN_WORDS = [
	'foreign',
	'international',
	'banyaga',
	'hollywood',
	'korean',
	'japanese',
	'french'
];
const OLDER = ['older', 'classic', 'luma', 'lumang', 'mas luma', 'old school'];
const NEWER = ['newer', 'recent', 'bago', 'bagong', 'latest'];

const norm = (s: string) =>
	String(s || '')
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9 ]+/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

/** The genre or theme key a word belongs to ("scary" -> horror), or null. A plural is read as its singular. */
function vocabKey(w: string): string | null {
	const forms = [w, w.replace(/(?:es|s)$/, '')];
	for (const [k, list] of Object.entries(VOCAB))
		if (
			list.some((v) =>
				forms.some(
					(x) => v.replace('*', '') === x || (v.endsWith('*') && x.startsWith(v.slice(0, -1)))
				)
			)
		)
			return k;
	return null;
}
export const NEW_TOPIC =
	/\b(?:new topic|different (?:movie|film|topic|one)|something (?:completely |totally )?different|start (?:over|again|fresh)|forget (?:that|it|all|everything)|never ?mind|let'?s (?:talk|discuss|switch|move)|new (?:chat|search|conversation))\b/i;
// Words that say "change what we had" rather than "ask about something else".
const MODIFIES =
	/\b(?:more|another|newer|older|recent|shorter|longer|less|fewer|similar|same|instead|also|but|only|those|these|them|that|except|without|plus|too|again|next|and)\b/;
const MORE =
	/^\s*(?:please\s+)?(?:(?:show|give|get)\s+(?:me\s+)?)?(?:\w+\s+)?(?:more|another|again|next|keep going)\b/i;
const NUMBERS: Record<string, number> = {
	one: 1,
	two: 2,
	three: 3,
	four: 4,
	five: 5,
	six: 6,
	seven: 7,
	eight: 8,
	nine: 9,
	ten: 10
};
/** The same for Filipino and Taglish: grammar, politeness and "newer" or "older", none of it a description. */
export const TAGALOG_FUNCTION_WORDS =
	'ang mga yung ung para may meron mayroon wala alam bang kang akong ako ikaw natin tayo puro naman lang din rin kasi mas iba ibang ulit pang pwede puwede gusto kong panoorin manood maganda magandang anong ano tungkol bago bagong luma lumang maikli maikling maiksi maiksing mahaba mahabang pelikula pelikulang palabas magrekomenda irekomenda rekomenda mairerekomenda sana talaga nang kung pero ganun ganon ganoon ganito ganyan ganung ganitong ganyang'.split(
		' '
	);
const FUNCTION_WORDS = new Set([
	...TAGALOG_FUNCTION_WORDS,
	...'the and for with from that this some any please recommend suggest show give want like love need looking find movie movies film films show shows tv television series season seasons episode episodes flick flicks one ones good great best nice worth watch watching about into out are was can you your would could should have has had get got something anything everything more other another few lot very really just also then than too between who whom whose what when where which while there their them they his her its him she not but feel feels feeling feelings mood vibe vibes tone kind type sort story stories character characters plot plots people person someone relationship relationships end ending ends become becomes becoming becomes make makes made set take takes place full lots tonight today weekend sunday saturday evening night rainy day days date time binge finish finished ended already yet still only similar like same maybe kinda bit little actually instead please thanks thank help mind watched seen ever never again thing things stuff title titles pick picks popular classic famous high highly rated well good better quality after before year years last past decade recent new newer newest old older long longer short shorter fewer minutes minute hour hours language languages based true real'.split(
		' '
	),
	...'tungkol pang na ay si ni kay sina nina ito iyon iyan siya sila kami tayo namin nila niya kanya ulit muli huli dulo bandang wakas kwento istorya tao mga nag mag pag noong kapag dahil hanggang sobrang masyado masyadong medyo talagang yan yun dun doon dito serye teleserye hindi huwag panoorin mapanood napanood please naman nga raw daw kaya basta lahat isa isang gabi ngayong bukas'.split(
		' '
	)
]);
/** The words of a request that say what it is about: no grammar, politeness, genre, country, era or number. */
export const contentWords = (text: string): string[] =>
	norm(text)
		.split(' ')
		.filter(
			(w) =>
				w.length > 2 &&
				!FUNCTION_WORDS.has(w) &&
				!vocabKey(w) &&
				!countriesOf(w).length &&
				!LANGUAGE_WORDS[w] &&
				!PH_WORDS.includes(w) &&
				!FOREIGN_WORDS.includes(w) &&
				!/^\d+s?$/.test(w)
		);
/** A change to the last answer ("something shorter", "but funnier") rather than a request that stands by itself. */
export const refines = (raw: string): boolean =>
	!NEW_TOPIC.test(raw) &&
	(/^\W*(?:and|but|plus|only|also|pero|yung)\b|\b(?:more|another|newer|older|shorter|longer|less|fewer|similar|same|instead|those|these|them|except|without|too|mas)\b/i.test(
		raw
	) ||
		(!contentWords(raw).length && !norm(raw).split(' ').some(vocabKey)));
const MILDER =
	/\b(?:less|not (?:too|so|very)|a (?:bit|little) less|slightly less|milder|tamer|toned down)\s+(scary|violent|intense|dark|gory|bloody|disturbing|graphic|frightening|creepy|heavy)\b/;
/** A request that only asks to change the subject ("let's discuss a different movie"): nothing left to search for. */
export function newTopicOnly(raw: string): boolean {
	if (!NEW_TOPIC.test(raw)) return false;
	const left = norm(raw.replace(new RegExp(NEW_TOPIC.source, 'gi'), ' '))
		.split(' ')
		.filter(
			(w) =>
				w.length > 2 &&
				!/^(?:the|and|about|movie|film|one|let|lets|talk|discuss|another|different|topic|please|want|can|you|new|get|show|some)$/.test(
					w
				)
		);
	return left.length === 0;
}

const KEYS = new Set([...Object.keys(VOCAB), ...Object.keys(CONCEPT_LABELS)]);
const COUNTRIES = new Set([...Object.values(COUNTRY_WORDS), ...Object.values(REGION_WORDS).flat()]);
/**
 * The intent a client sends back is not trusted: only known keys and values pass, every list is short, and countries
 * must be names the parser itself produces (they reach a SQL array).
 */
export function sanitizeFilter(v: unknown): Partial<Filter> {
	if (typeof v !== 'object' || v === null || Array.isArray(v)) return {};
	const o = v as Record<string, unknown>;
	const list = (x: unknown, ok: (s: string) => boolean, max = 8) =>
		Array.isArray(x)
			? [...new Set(x.filter((s): s is string => typeof s === 'string' && ok(s)))].slice(0, max)
			: [];
	const int = (x: unknown, lo: number, hi: number) =>
		typeof x === 'number' && Number.isInteger(x) && x >= lo && x <= hi ? x : null;
	const out: Partial<Filter> = {};
	const genres = list(o.genres, (s) => KEYS.has(s));
	if (genres.length) out.genres = genres;
	const themes = list(o.themes, (s) => KEYS.has(s));
	if (themes.length) out.themes = themes;
	const ex = list(o.excludeGenres, (s) => KEYS.has(s));
	if (ex.length) out.excludeGenres = ex;
	const terms = list(o.excludeTerms, (s) => /^[a-z0-9' -]{3,30}$/.test(s));
	if (terms.length) out.excludeTerms = terms;
	const countries = list(o.countries, (s) => COUNTRIES.has(s));
	if (countries.length) out.countries = countries;
	const languages = list(o.languages, (s) => LANGUAGES.has(s));
	if (languages.length) out.languages = languages;
	if (o.origin === 'PH' || o.origin === 'INTL') out.origin = o.origin;
	const before = int(o.before, 1850, 2100);
	const after = int(o.after, 1850, 2100);
	if (before !== null) out.before = before;
	if (after !== null) out.after = after;
	const maxRuntime = int(o.maxRuntime, 1, 600);
	if (maxRuntime !== null) out.maxRuntime = maxRuntime;
	const concepts = list(o.concepts, (s) => s in CONCEPTS);
	if (concepts.length) out.concepts = concepts;
	if (o.medium === 'film' || o.medium === 'show' || o.medium === 'all') out.medium = o.medium;
	for (const k of ['minSeasons', 'maxSeasons', 'minEpisodes', 'maxEpisodes'] as const) {
		const n = int(o[k], 1, 9999);
		if (n !== null) out[k] = n;
	}
	for (const k of ['minRuntime', 'minTotal', 'maxTotal'] as const) {
		const n = int(o[k], 1, 999_999);
		if (n !== null) out[k] = n;
	}
	if (o.mini === true) out.mini = true;
	if (typeof o.ended === 'boolean') out.ended = o.ended;
	if (o.obscure === true) out.obscure = true;
	if (o.acclaimed === true) out.acclaimed = true;
	if (o.release === 'new' || o.release === 'recent' || o.release === 'upcoming')
		out.release = o.release;
	if (typeof o.query === 'string' && /^[^\n\r<>]{4,240}$/u.test(o.query)) out.query = o.query;
	if (typeof o.anchor === 'string' && /^[^\n\r<>]{1,100}$/u.test(o.anchor)) out.anchor = o.anchor;
	if (typeof o.names === 'string' && /^[\p{L}\p{M}\p{N} .,'’&+-]{2,80}$/u.test(o.names))
		out.names = o.names;
	const isId = (s: string) => /^[A-Za-z0-9_-]{1,24}$/.test(s);
	if (typeof o.anchorId === 'string' && isId(o.anchorId)) out.anchorId = o.anchorId;
	if (o.milder === true) out.milder = true;
	const skip = list(o.skip, isId, 60);
	if (skip.length) out.skip = skip;
	return out;
}
const unionOf = (a: string[] = [], b: string[] = []) => [...new Set([...a, ...b])];

export function parseQuery(raw: string, previous: Partial<Filter> = {}): Filter {
	// "Let's talk about a different movie": nothing carries over.
	const reset = NEW_TOPIC.test(raw);
	const prev: Partial<Filter> = reset ? {} : previous;
	const ex = extractExclusions(raw);
	// "Found family", "a crime family": who the story is about, not a film for the family.
	const text = ex.rest.replace(
		/(?<!\bfor (?:\p{L}+ )?)\b(?:found|chosen|crime|mafia|royal|broken|dysfunctional|estranged|immigrant|entire|whole|(?:my|his|her|their|a|the|one)(?: \p{L}+)?)\s+family\b(?! (?:movies?|films?|shows?|series|friendly))/giu,
		' '
	);
	const t = ` ${norm(text)} `;
	const words = norm(text).split(' ');
	const has = (w: string) =>
		w.endsWith('*')
			? t.includes(` ${w.slice(0, -1)}`)
			: t.includes(` ${w} `) ||
				// Plurals: "comedies", "horrors", "westerns".
				(!w.includes(' ') && t.includes(` ${w.replace(/y$/, 'ie')}s `)) ||
				(!w.includes(' ') && t.includes(` ${w}s `)) ||
				// One-word vocabulary tolerates a typo ("horor", "comdey", "thirller"); phrases must be exact.
				(!w.includes(' ') && w.length >= 5 && words.some((x) => typoOf(x, w)));
	const genres = Object.entries(GENRE_WORDS)
		.filter(([, ws]) => ws.some(has))
		.map(([g]) => g);
	const q: Filter = {
		genres: genres.length ? genres : (prev.genres ?? []),
		origin: PH_WORDS.some(has) ? 'PH' : FOREIGN_WORDS.some(has) ? 'INTL' : (prev.origin ?? null),
		// A new topic (new genres) resets carried-over date filters; "older/newer" follow-ups keep the topic.
		before: genres.length ? null : (prev.before ?? null),
		after: genres.length ? null : (prev.after ?? null),
		exclude: prev.exclude ?? []
	};
	const themes = Object.entries(THEME_WORDS)
		.filter(([, ws]) => ws.some(has))
		.map(([k]) => k);
	if (themes.length) q.themes = themes;
	else if (prev.themes?.length && !genres.length) q.themes = prev.themes;
	// What the viewer ruled out is a hard constraint: a concept ("ghosts" -> supernatural), a genre ("no romance") or a plain
	// word that only titles and series names can be checked against ("Batman"). It never doubles as something wanted.
	const keys = new Set(ex.concepts);
	const terms: string[] = [];
	for (const w of ex.terms) {
		const k = vocabKey(w);
		if (k) keys.add(k);
		else terms.push(w);
	}
	const milder = ex.milder || MILDER.test(norm(raw));
	const excludeKeysNow = keys;
	if (milder) {
		const scary = MILDER.exec(norm(raw))?.[1];
		if (!scary || /scary|intense|dark|disturbing|frightening|creepy|heavy/.test(scary))
			keys.add('horror');
		if (!scary || /violent|gory|bloody|graphic|intense/.test(scary)) keys.add('gore');
		if (q.genres.includes('horror')) q.genres = q.genres.filter((g) => g !== 'horror');
		// "Less scary" after a horror answer still wants suspense, just not frights.
		const kept = (prev.genres ?? []).filter((g) => !excludeKeysNow.has(g) && g !== 'horror');
		if (!q.genres.length && kept.length)
			q.genres = kept; // "thrillers", then "less scary": still thrillers
		else if (!q.genres.length && prev.genres?.includes('horror'))
			q.genres = ['thriller', 'mystery'];
		q.milder = true;
	} else if (prev.milder && !genres.length) q.milder = true;
	// A new topic (new genres) drops the earlier exclusions; a change to the last answer ("also", "but", "more") keeps them.
	const keepPrev = !genres.length || MODIFIES.test(` ${norm(raw)} `);
	const excludeKeys = unionOf(keepPrev ? prev.excludeGenres : [], [...keys]);
	const excludeTerms = unionOf(keepPrev ? prev.excludeTerms : [], terms);
	if (excludeKeys.length) {
		q.excludeGenres = excludeKeys;
		q.genres = q.genres.filter((g) => !excludeKeys.includes(g));
		if (q.themes) q.themes = q.themes.filter((g) => !excludeKeys.includes(g));
	}
	if (excludeTerms.length) q.excludeTerms = excludeTerms;
	const nraw = norm(raw);
	// The viewer's own description, minus what they ruled out. A short follow-up ("something darker") adds to the earlier
	// description; a new topic starts over.
	const said = ex.rest
		.replace(new RegExp(MILDER.source, 'gi'), ' ')
		.replace(
			/\b(?:nothing|no|not)?\s*(?:longer|shorter|more|less|over|under|older|newer|before|after|since) than\s+\d+\s*(?:minutes?|mins?|hours?|hrs?)?/gi,
			' '
		)
		.replace(/\b(?:under|within|before|after|since)\s+\d+\s*(?:minutes?|mins?|hours?|hrs?)?/gi, ' ')
		.replace(/\s+/g, ' ')
		.replace(/^[ ,.]+|[ ,.]+$/g, '')
		.trim();
	// Only words that say something beyond genre, place, era and politeness are a description worth ranking by meaning.
	const about = contentWords(said).length;
	const adds = about === 1 && keepPrev && !!prev.query && !/\b(?:about|tungkol)\b/i.test(said);
	if (adds) q.query = `${prev.query} ${said}`.slice(0, 240);
	else if (about) q.query = said.slice(0, 240);
	else if (keepPrev && prev.query) q.query = prev.query;
	if (MORE.test(raw) && !genres.length) q.more = true;
	const num = nraw.match(
		/\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\b(?= (?:more|other|another|new|different|movies|films|shows|series|titles|recommendations|suggestions|picks))/
	);
	if (num) q.count = Math.min(Number(num[1]) || NUMBERS[num[1]] || 0, 8) || undefined;
	if (/\bsurprise me\b|\bsorpresahin ako\b|\bbahala ka\b/.test(nraw)) {
		q.surprise = true;
		q.genres = [];
	}
	const countries = [...new Set(words.flatMap(countriesOf))];
	// A language is what is spoken: "Spanish language thrillers" must not turn into films made in Spain.
	const spoken = [...t.matchAll(LANGUAGE_RE)].flatMap((m) => [m[1] ?? m[2]]);
	if (spoken.length) {
		q.languages = [...new Set(spoken.map((w) => LANGUAGE_WORDS[w]))];
		const drop = new Set(spoken.flatMap((w) => (COUNTRY_WORDS[w] ? [COUNTRY_WORDS[w]] : [])));
		const kept = countries.filter((c) => !drop.has(c));
		if (kept.length) q.countries = kept;
	} else if (prev.languages?.length && !genres.length) q.languages = prev.languages;
	if (!spoken.length) {
		if (countries.length) q.countries = countries;
		else if (prev.countries?.length && !genres.length) q.countries = prev.countries;
	}
	const mins = t.match(
		/ (?:under|below|less than|shorter than|within|at most|max|maximum) (\d{2,3}) ?(min|mins|minutes)? /
	);
	const hours = t.match(
		/ (?:under|below|less than|shorter than|within|at most|max) (\d(?: \d)?|one|two|three|four) ?(?:hour|hours|hr|hrs) /
	);
	// "Under 10" with no unit is an age ("kids under 10"), not ten minutes.
	const cap = t.match(
		/ (?:nothing|no|not|never) (?:any )?(?:longer|more|over) than (\d{2,3}) ?(?:min|mins|minutes)? /
	);
	if (cap) q.maxRuntime = Number(cap[1]);
	else if (mins && (mins[2] || Number(mins[1]) >= 40)) q.maxRuntime = Number(mins[1]);
	else if (hours) {
		const n = NUMBER_WORDS.indexOf(hours[1]);
		q.maxRuntime = Math.round((n >= 0 ? n + 1 : Number(hours[1].replace(' ', '.'))) * 60);
	} else if (prev.maxRuntime && !genres.length) q.maxRuntime = prev.maxRuntime;
	// "2001-2009" (the hyphen is a space once normalised): both ends are included.
	const range = t.match(/ ((?:19|20)\d\d) (?:to |through |until |till )?((?:19|20)\d\d) /);
	const decade = range ? null : (t.match(/ ((?:19|20)\d\d)s /) ?? t.match(DECADE));
	const bound = t.match(
		/ (before|prior to|earlier than|after|since|later than) ((?:18|19|20)\d\d) /
	);
	const oldEra = !decade && OLD_ERA.test(t);
	if (range && Number(range[1]) < Number(range[2])) {
		q.after = Number(range[1]) - 1;
		q.before = Number(range[2]) + 1;
	} else if (decade) {
		// "1990s" is the year; "90s" is 1990 from 30 up and 2000 and later below it.
		const two = decade[1].length === 2 ? Number(decade[1]) : null;
		const y = decade[1].length === 4 ? Number(decade[1]) : two! >= 30 ? 1900 + two! : 2000 + two!;
		// "early 2000s" is the first four years, "mid" the middle four, "late 90s" the last four.
		const part = / (early|mid|late) (?:19|20)?\d0 ?s /.exec(t)?.[1];
		const from = part === 'early' ? 0 : part === 'mid' ? 3 : part === 'late' ? 6 : 0;
		const to = part === 'early' ? 3 : part === 'mid' ? 6 : 9;
		q.after = y + from - 1;
		q.before = y + to + 1;
	} else if (bound) {
		// "before 1960" is the years up to 1959; "after 1990" is the years from 1991.
		if (/^(?:before|prior to|earlier than)$/.test(bound[1])) {
			q.before = Number(bound[2]);
			q.after = null;
		} else {
			q.after = Number(bound[2]);
			q.before = null;
		}
	} else if (oldEra) {
		q.before = 1990;
		q.after = null;
	} else if (prev.lastYears?.length) {
		if (OLDER.some(has)) {
			q.before = Math.min(...prev.lastYears);
			q.after = null;
		} else if (NEWER.some(has)) {
			q.after = Math.max(...prev.lastYears);
			q.before = null;
		}
	}
	const NOW = new Date().getFullYear();
	// "the last decade", "past 5 years": that many years back from this year, this year included.
	const span = t.match(
		/ (?:the )?(?:last|past) (?:(\d{1,2}) years|decade|ten years|couple of years|few years) /
	);
	if (span && !decade && !range && !bound)
		q.after = NOW - (span[1] ? Number(span[1]) : /couple|few/.test(span[0]) ? 3 : 10) - 1;
	if (
		q.after === null &&
		!decade &&
		['recent', 'recently', 'new releases', 'latest', 'bagong labas'].some(has)
	)
		q.after = NOW - 9;
	return q;
}
