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

const GENRE_WORDS: Record<string, string[]> = {
	horror: ['horror', 'scary', 'katatakutan', 'nakakatakot', 'takot', 'multo', 'aswang'],
	comedy: ['comedy', 'funny', 'komedya', 'nakakatawa', 'tawa', 'katatawanan'],
	romance: ['romance', 'romantic', 'love', 'kilig', 'pag ibig', 'pagibig', 'romansa', 'hugot'],
	drama: ['drama', 'madrama', 'iyak', 'nakakaiyak', 'sad'],
	action: ['action', 'aksyon', 'bakbakan', 'fight'],
	war: ['war', 'giyera', 'digmaan', 'history', 'historical', 'kasaysayan', 'bayani'],
	documentary: ['documentary', 'dokumentaryo'],
	animated: ['animated', 'animation', 'anime', 'cartoon'],
	crime: ['crime', 'krimen', 'thriller', 'pulis', 'gangster'],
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
	const has = (w: string) => t.includes(` ${w} `);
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
	}
	if (OLDER.some(has) && prev.lastYears?.length) q.before = Math.min(...prev.lastYears);
	if (NEWER.some(has) && prev.lastYears?.length) q.after = Math.max(...prev.lastYears);
	return q;
}
