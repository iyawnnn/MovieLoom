// TMDB text for a film page or Quick View. Returns null while TMDB is off, so nothing here can appear then.
// An adult-flagged record never shows its overview (it can be explicit); the Mature gate for the page is unchanged.
import { eq } from 'drizzle-orm';
import { filmTmdb } from '../db/schema';
import type { Db } from '../db/types';
import { tmdbEnabled } from '../providers';

export interface TmdbInfo {
	overview: string | null;
	tagline: string | null;
	genres: string[];
	keywords: string[];
	cast: string[];
	directors: string[];
}

export async function tmdbInfo(db: Db, filmId: string): Promise<TmdbInfo | null> {
	if (!tmdbEnabled()) return null;
	const [r] = await db
		.select({
			overview: filmTmdb.overview,
			tagline: filmTmdb.tagline,
			genres: filmTmdb.genres,
			keywords: filmTmdb.keywords,
			cast: filmTmdb.cast,
			directors: filmTmdb.directors,
			adult: filmTmdb.adult
		})
		.from(filmTmdb)
		.where(eq(filmTmdb.filmId, filmId));
	if (!r) return null;
	const { adult, ...info } = r;
	return adult ? { ...info, overview: null, tagline: null } : info;
}
