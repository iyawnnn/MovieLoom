// "For you" shelf for the home page: derived only from the user's own library rows and stored catalog data.
// Two dependent rounds, four bounded reads, no per-film queries.
import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import type { FilmSummary } from '../../types';
import { relatedUsable, summaryCols, toSummary } from '../catalog/common';
import { films, library, related, watchEvents } from '../db/schema';
import type { Db } from '../db/types';
import { eventWeight, type LibraryRow } from '../reco/affinity';
import type { RelatedEdge } from '../reco/related';
import { forYou, type CatalogFilm } from '../reco/shelves';

export interface ForYouItem {
	film: FilmSummary;
	reason: string;
}

const MAX_LIBRARY = 500;
const MAX_EVENTS = 2000;
const MAX_CANDIDATES = 1500;
const MIN_SIGNALS = 3;

const directorsOf = sql<
	string[]
>`coalesce((select array_agg(p.name order by p.name) from credits c join people p on p.id = c.person_id where c.film_id = films.id and c.role = 'director'), '{}')`;

/** Empty when the user has too few signals: a new account gets no shelf, never filler. */
export async function getForYou(
	db: Db,
	userId: string,
	o: { includeMature?: boolean; limit?: number } = {}
): Promise<ForYouItem[]> {
	const [libRows, events] = await Promise.all([
		db
			.select()
			.from(library)
			.where(eq(library.userId, userId))
			.orderBy(desc(library.updatedAt))
			.limit(MAX_LIBRARY),
		db
			.selectDistinct({ filmId: watchEvents.filmId })
			.from(watchEvents)
			.where(eq(watchEvents.userId, userId))
			.limit(MAX_EVENTS)
	]);
	const watched = new Set(events.map((e) => e.filmId));
	const rows = new Map<string, LibraryRow>();
	for (const r of libRows)
		rows.set(r.filmId, {
			filmId: r.filmId,
			watchlist: r.watchlist,
			favorite: r.favorite,
			rating: r.rating,
			watched: watched.has(r.filmId)
		});
	for (const id of watched)
		if (!rows.has(id))
			rows.set(id, { filmId: id, watchlist: false, favorite: false, rating: null, watched: true });
	const events_ = [...rows.values()];
	if (events_.filter((r) => eventWeight(r) !== null).length < MIN_SIGNALS) return [];

	const libIds = events_.filter((r) => eventWeight(r) !== null).map((r) => r.filmId);
	const [filmRows, edgeRows] = await Promise.all([
		db
			.select({ ...summaryCols, directors: directorsOf })
			.from(films)
			.where(
				or(
					and(eq(films.tier, 'A'), o.includeMature ? undefined : eq(films.mature, false)),
					inArray(films.id, libIds)
				)
			)
			.orderBy(films.id)
			.limit(MAX_CANDIDATES + libIds.length),
		db
			.select({
				filmId: related.filmId,
				relatedId: related.relatedId,
				source: related.source,
				score: related.score
			})
			.from(related)
			.where(and(inArray(related.filmId, libIds), relatedUsable()))
	]);

	const summaries = new Map<string, FilmSummary>();
	const catalog: CatalogFilm[] = filmRows.map((r) => {
		summaries.set(r.id, toSummary(r));
		return {
			id: r.id,
			title: r.title,
			tier: r.tier,
			mature: r.mature,
			genres: r.genres,
			directors: r.directors,
			popularity: 0
		};
	});
	const edges: RelatedEdge[] = edgeRows;
	return forYou({ events: events_ }, catalog, edges, {
		includeMature: o.includeMature,
		limit: o.limit ?? 12,
		minSignals: MIN_SIGNALS
	}).map((s) => ({ film: summaries.get(s.id)!, reason: s.reason }));
}
