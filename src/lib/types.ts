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
	/** Absolute URL on the Blob store, or null while no image is cached. */
	posterUrl: string | null;
	backdropUrl: string | null;
}

export interface Shelf {
	id: string;
	title: string;
	/** Why these films are here, in words a visitor can read. Always derived from data, never hand-picked. */
	reason: string;
	films: FilmSummary[];
}
