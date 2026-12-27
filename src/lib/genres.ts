// Wikidata genre labels ("drama film", "romantic comedy film") are data, not copy. Queries keep the raw label.

/** "drama film" -> "Drama", "science fiction film" -> "Science fiction", "film noir" -> "Film noir". */
export function genreLabel(raw: string): string {
	const s = raw.trim().replace(/\s+film$/i, '');
	return s.charAt(0).toUpperCase() + s.slice(1);
}
