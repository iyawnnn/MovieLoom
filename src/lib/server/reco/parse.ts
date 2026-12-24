// Text -> structured filter for English, Tagalog and Taglish. Vocabulary only; no film data lives here.

export interface Filter {
	genres: string[];
	origin: 'PH' | 'INTL' | null;
	/** Exclusive bounds on release year. */
	before: number | null;
	after: number | null;
	exclude: string[];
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
		'kilabot'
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
		'patawa'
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
		'hugot'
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
		'tearjerker'
	],
	action: ['action', 'aksyon', 'aksiyon', 'bakbakan', 'fight'],
	war: ['war', 'giyera', 'digmaan'],
	historical: ['history', 'historical', 'kasaysayan', 'bayani'],
	documentary: ['documentary', 'dokumentaryo', 'docu'],
	animated: ['animated', 'animation', 'animasyon', 'anime', 'cartoon'],
	// Not "thriller": that is its own genre below, so a thriller request never returns plain crime films.
	crime: ['crime', 'krimen', 'pulis', 'gangster', 'mafia'],
	thriller: ['thriller', 'suspense', 'suspenseful', 'kapanapanabik*', 'nakakakaba*', 'kakaba'],
	mystery: ['mystery', 'misteryo', 'whodunit', 'detective', 'detektib'],
	family: ['family', 'kids', 'pambata', 'pampamilya', 'pamilya'],
	fantasy: ['fantasy', 'pantasya', 'engkanto*'],
	adventure: ['adventure', 'pakikipagsapalaran'],
	'science fiction': ['sci fi', 'science fiction', 'space', 'kalawakan'],
	musical: ['musical', 'musikal', 'kanta']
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
	const has = (w: string) =>
		w.endsWith('*') ? t.includes(` ${w.slice(0, -1)}`) : t.includes(` ${w} `);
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
