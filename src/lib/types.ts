// Shapes shared by the catalog queries (server) and the UI. Plain data only, safe to send to the browser.
export type Tier = 'A' | 'B' | 'C';

export interface FilmSummary {
	id: string;
	/** Display title: the original title first (SPEC), English as a fallback. */
	title: string;
	titleEn: string | null;
	year: number | null;
	genres: string[];
	tier: Tier;
	mature: boolean;
	/** Same-origin /art path, or null when the film has no stored image (the UI shows a placeholder). */
	posterUrl: string | null;
	backdropUrl: string | null;
}

/** A film featured in the home hero, with the text the hero shows. */
export interface HeroFilm extends FilmSummary {
	overview: string | null;
	cast: string[];
	castTotal: number;
}

export interface Shelf {
	id: string;
	title: string;
	/** Why these films are here, in words a visitor can read. Always derived from data, never hand-picked. */
	reason: string;
	/** landscape (16:9 backdrop cards) or poster (2:3) row; defaults to landscape. */
	variant?: 'landscape' | 'poster';
	films: FilmSummary[];
}
