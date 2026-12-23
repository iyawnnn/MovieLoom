export interface LibraryRow {
	filmId: string;
	watchlist: boolean;
	favorite: boolean;
	/** 1..10, or null when unrated. */
	rating: number | null;
	watched: boolean;
}

export interface FilmTraits {
	genres: string[];
	directors: string[];
}

export interface Affinity {
	genres: Map<string, number>;
	directors: Map<string, number>;
	/** Rows that carried a signal and whose film is known. */
	signals: number;
}

const RATING_CENTRE = 5.5;
const FAVORITE = 1;
const WATCHED = 0.25;

/** Signed weight of one library row, or null when it carries no signal (e.g. watchlist only). */
export function eventWeight(r: LibraryRow): number | null {
	if (r.rating === null && !r.favorite && !r.watched) return null;
	return (
		(r.rating === null ? 0 : (r.rating - RATING_CENTRE) / 4.5) +
		(r.favorite ? FAVORITE : 0) +
		(r.watched ? WATCHED : 0)
	);
}

export function buildAffinity(
	rows: LibraryRow[],
	films: ReadonlyMap<string, FilmTraits>
): Affinity {
	const out: Affinity = { genres: new Map(), directors: new Map(), signals: 0 };
	// Sorted so float sums do not depend on input order.
	for (const r of [...rows].sort((a, b) =>
		a.filmId < b.filmId ? -1 : a.filmId > b.filmId ? 1 : 0
	)) {
		const film = films.get(r.filmId);
		const w = eventWeight(r);
		if (!film || w === null) continue;
		out.signals++;
		for (const g of new Set(film.genres)) out.genres.set(g, (out.genres.get(g) ?? 0) + w);
		for (const d of new Set(film.directors)) out.directors.set(d, (out.directors.get(d) ?? 0) + w);
	}
	return out;
}
