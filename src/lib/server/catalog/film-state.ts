import { and, eq } from 'drizzle-orm';
import type { FilmState } from '../../library-client';
import { getReaction } from '../personal/store';
import { library, watchEvents } from '../db/schema';
import type { Db } from '../db/types';

/** One film's library state for one user. */
export async function filmLibraryState(db: Db, userId: string, filmId: string): Promise<FilmState> {
	const [[row], [seen]] = await Promise.all([
		db
			.select({
				watchlist: library.watchlist,
				watching: library.watching,
				favorite: library.favorite,
				rating: library.rating
			})
			.from(library)
			.where(and(eq(library.userId, userId), eq(library.filmId, filmId))),
		db
			.select({ id: watchEvents.id })
			.from(watchEvents)
			.where(and(eq(watchEvents.userId, userId), eq(watchEvents.filmId, filmId)))
			.limit(1)
	]);
	return {
		watchlist: row?.watchlist ?? false,
		watching: row?.watching ?? false,
		favorite: row?.favorite ?? false,
		rating: row?.rating ?? null,
		watched: !!seen,
		reaction: await getReaction(db, userId, filmId)
	};
}
