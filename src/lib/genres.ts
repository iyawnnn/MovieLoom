// Wikidata genre labels ("drama film", "romantic comedy film") are data, not copy. Queries keep the raw label.

/** "drama film" -> "Drama", "science fiction film" -> "Science fiction", "film noir" -> "Film noir". */
export function genreLabel(raw: string): string {
	const s = raw.trim().replace(/\s+film$/i, '');
	return s.charAt(0).toUpperCase() + s.slice(1);
}

/** The label for use mid-sentence: "Drama" -> "drama", but "LGBT-related" keeps its capitals. */
export function genreInline(raw: string): string {
	const l = genreLabel(raw);
	return /^[A-Z]{2}/.test(l) ? l : l.charAt(0).toLowerCase() + l.slice(1);
}
