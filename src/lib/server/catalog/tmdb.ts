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
	/** ISO 639-1 code. */
	originalLanguage: string | null;
	/** ISO date, when TMDB gives a full one. */
	releaseDate: string | null;
	companies: string[];
	/** Billing order, with the part played and a portrait where TMDB has them. */
	billed: { name: string; character: string | null; photoUrl: string | null }[];
}

const PORTRAIT = 'https://image.tmdb.org/t/p/w185';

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
			originalLanguage: filmTmdb.originalLanguage,
			extras: filmTmdb.extras,
			adult: filmTmdb.adult
		})
		.from(filmTmdb)
		.where(eq(filmTmdb.filmId, filmId));
	if (!r) return null;
	const { adult, extras, ...rest } = r;
	const info: TmdbInfo = {
		...rest,
		releaseDate: extras?.releaseDate ?? null,
		companies: extras?.companies ?? [],
		billed: (extras?.cast ?? []).map((c) => ({
			name: c.name,
			character: c.character,
			photoUrl: c.profile ? PORTRAIT + c.profile : null
		}))
	};
	return adult ? { ...info, overview: null, tagline: null } : info;
}
