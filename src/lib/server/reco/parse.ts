// Text -> structured filter for English, Tagalog and Taglish. Vocabulary only; no film data lives here.
import { typoOf } from './cues';

export interface Filter {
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
}

// Keys are substrings of Wikidata genre labels ("horror" matches "horror film"). A trailing * matches a word prefix,
// so Tagalog affixed forms (nakakatakot, nakakatakutan, katatakut-takot) need one entry.
const GENRE_WORDS: Record<string, string[]> = {
	horror: [
		'horror',
		'scary',
		'creepy',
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
		'mind bending',
		'mindbending',
		'plot twist',
		'twist',
		'twists',
		'kapanapanabik*',
		'nakakakaba*',
		'kakaba',
		'may twist'
	],
	mystery: ['mystery', 'misteryo', 'whodunit', 'detective', 'detektib', 'puzzle', 'mind bending'],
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
	war: ['war film', 'war drama', 'anti-war']
};
/** Label fragments that a genre key matches in the catalog (case-insensitive substring). */
export const genreStems = (genre: string): string[] => STEMS[genre] ?? [genre];

// Words that sharpen a genre request. Matched against genre labels only to rank, so a word no film carries does nothing.
const THEME_WORDS: Record<string, string[]> = {
	psychological: ['psychological', 'mind bending', 'mindbending', 'paranoid', 'paranoia', 'baliw'],
	supernatural: ['supernatural', 'paranormal', 'ghost', 'haunted', 'multo', 'engkanto*'],
	slasher: ['slasher'],
	zombie: ['zombie', 'zombies'],
	noir: ['noir'],
	heist: ['heist'],
	dystopian: ['dystopian', 'dystopia'],
	'coming-of-age': ['coming of age'],
	romantic: ['romcom', 'rom com', 'romcoms']
};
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

export function parseQuery(text: string, prev: Partial<Filter> = {}): Filter {
	const t = ` ${norm(text)} `;
	const words = norm(text).split(' ');
	const has = (w: string) =>
		w.endsWith('*')
			? t.includes(` ${w.slice(0, -1)}`)
			: t.includes(` ${w} `) ||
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
	const decade = t.match(/ ((?:19|20)\d\d)s /);
	if (decade) {
		const y = Number(decade[1]);
		q.after = y - 1;
		q.before = y + 10;
	} else if (prev.lastYears?.length) {
		if (OLDER.some(has)) {
			q.before = Math.min(...prev.lastYears);
			q.after = null;
		} else if (NEWER.some(has)) {
			q.after = Math.max(...prev.lastYears);
			q.before = null;
		}
	}
	return q;
}
