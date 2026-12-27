// Wikidata genre labels ("drama film", "romantic comedy film") are data, not copy. Queries keep the raw label.

/** "drama film" -> "Drama", "science fiction film" -> "Science fiction", "film noir" -> "Film noir". */
export function genreLabel(raw: string): string {
	const s = raw.trim().replace(/\s+film$/i, '');
	return s.charAt(0).toUpperCase() + s.slice(1);
}

/** The genres offered as filters, by TMDB's names. The catalog's narrower labels stay in the data, for search and Ask. */
export const MAIN_GENRES = [
	'Action',
	'Adventure',
	'Animation',
	'Comedy',
	'Crime',
	'Documentary',
	'Drama',
	'Family',
	'Fantasy',
	'History',
	'Horror',
	'Music',
	'Mystery',
	'Romance',
	'Science Fiction',
	'Thriller',
	'War',
	'Western'
];
const SAME: Record<string, string> = {
	animated: 'Animation',
	historical: 'History',
	musical: 'Music'
};
/** The main genre a catalog label names ("drama film" is Drama), or undefined for a narrower one ("wuxia film"). */
export function mainGenre(raw: string): string | undefined {
	const label = genreLabel(raw).toLowerCase();
	return SAME[label] ?? MAIN_GENRES.find((g) => g.toLowerCase() === label);
}
