import { and, asc, eq, isNotNull, ne } from 'drizzle-orm';
import { films, images } from '../db/schema';
import { tmdbEnabled } from '../providers';
import type { Db } from '../db/types';
import type { ArtKind } from './source';

/** Stored source URL of a film's image. Tier C films never get artwork; same provider order as the catalog summaries. */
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
		.orderBy(asc(images.provider), asc(images.id))
		.limit(1);
	return row?.url ?? null;
};
