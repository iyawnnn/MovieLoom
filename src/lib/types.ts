// Shapes shared by the catalog queries (server) and the UI. Plain data only, safe to send to the browser.
export type Tier = 'A' | 'B' | 'C';

/** A provider's audience score. The source is always named; a TMDB score is never presented as IMDb's. */
export interface FilmRating {
	source: 'TMDB';
	/** 0-10, one decimal. */
	score: number;
	votes: number;
}

export interface FilmSummary {
	id: string;
	/** Display title: the English distribution title when stored, else the original. */
	title: string;
	/** The original title when it differs from `title`: secondary text, never the headline. */
	titleOriginal: string | null;
	year: number | null;
	genres: string[];
	tier: Tier;
	mature: boolean;
	/** A TMDB CDN URL or a same-origin /art path, or null when the film has no stored image. Size it with src/lib/art.ts. */
	posterUrl: string | null;
	backdropUrl: string | null;
	/** A 16:9 still that carries the English title, for shelf cards; the backdrop is used when there is none. */
	cardUrl?: string | null;
	/** Audience rating with its source and vote count; null when the provider has none. */
	rating?: FilmRating | null;
	/** US age rating (G, PG, PG-13, R ...) when TMDB has one. */
	certification?: string | null;
}

/** A film featured in the home hero, with the text the hero shows. */
export interface HeroFilm extends FilmSummary {
	overview: string | null;
	/** English title artwork (transparent PNG); the title is set in type when there is none. */
	logoUrl: string | null;
	/** A verified trailer is on file. */
	hasTrailer: boolean;
}

export interface Shelf {
	id: string;
	title: string;
	/** Why these films are here, in words a visitor can read. Always derived from data, never hand-picked. */
	reason: string;
	/** landscape (16:9 backdrop cards) or poster (2:3) row; defaults to landscape. */
	variant?: 'landscape' | 'poster';
	films: FilmSummary[];
	/** The category holds more films than the row: it gets a "See all". */
	more?: boolean;
	/** Trending only: each film's real place in TMDB's list, which stays true when watched films are left out. */
	places?: Record<string, number>;
}
