import { and, asc, eq, isNotNull, ne, sql } from 'drizzle-orm';
import { films, images } from '../db/schema';
import { tmdbEnabled } from '../providers';
import type { Db } from '../db/types';
import type { ArtKind } from './source';

/** Stored source URL of a film's image. Tier C films never get artwork; TMDB last: the page loads that
 * copy from TMDB's CDN itself, so when it asks here the other provider's copy is the useful one. */
export const createArtLookup = (db: Db) => async (filmId: string, kind: ArtKind) => {
	const [row] = await db
		.select({ url: images.sourceUrl })
		.from(images)
		.innerJoin(films, eq(films.id, images.filmId))
		.where(
			and(
				eq(images.filmId, filmId),
				eq(images.kind, kind),
				isNotNull(images.sourceUrl),
				ne(films.tier, 'C'),
				tmdbEnabled() ? undefined : ne(images.provider, 'tmdb')
			)
		)
		.orderBy(sql`${images.provider} = 'tmdb'`, asc(images.provider), asc(images.id))
		.limit(1);
	return row?.url ?? null;
};
