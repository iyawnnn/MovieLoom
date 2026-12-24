// Series pages (SPEC FR-F1..F3). Verified members carry an ordinal and a source; the rest are listed by year only.
import { and, asc, count, eq, sql } from 'drizzle-orm';
import type { FilmSummary } from '../../lib/types';
import { films, series, seriesMembers } from '../../lib/server/db/schema';
import type { Db } from '../../lib/server/db/types';
import {
	summaryCols,
	toSummary,
	visible,
	type CatalogOptions
} from '../../lib/server/catalog/common';

export async function listSeries(db: Db, o: CatalogOptions) {
	return db
		.select({
			id: series.id,
			name: series.name,
			count: count(),
			verified: sql<number>`(count(*) filter (where ${seriesMembers.verified}))::int`
		})
		.from(series)
		.innerJoin(seriesMembers, eq(seriesMembers.seriesId, series.id))
		.innerJoin(films, eq(films.id, seriesMembers.filmId))
		.where(visible(o, { allowB: true }))
		.groupBy(series.id, series.name)
		.orderBy(asc(series.name), asc(series.id));
}

export interface SeriesMember {
	film: FilmSummary;
	/** Present only for source-verified release steps. */
	ordinal: number | null;
	sourceUrl: string | null;
	/** Present only for source-verified chronological story steps. */
	storyOrdinal: number | null;
	storySourceUrl: string | null;
}

export async function getSeries(
	db: Db,
	id: string,
	o: CatalogOptions
): Promise<{ id: string; name: string; complete: boolean; members: SeriesMember[] } | null> {
	const [s] = await db
		.select({
			id: series.id,
			name: series.name,
			memberCount: sql<number>`(select count(*)::int from series_members where series_id = ${id})`
		})
		.from(series)
		.where(eq(series.id, id));
	if (!s) return null;
	const rows = await db
		.select({
			...summaryCols,
			ordinal: seriesMembers.ordinal,
			verified: seriesMembers.verified,
			sourceUrl: seriesMembers.sourceUrl,
			storyOrdinal: seriesMembers.storyOrdinal,
			storySourceUrl: seriesMembers.storySourceUrl
		})
		.from(seriesMembers)
		.innerJoin(films, eq(films.id, seriesMembers.filmId))
		.where(and(eq(seriesMembers.seriesId, id), visible(o, { allowB: true })))
		.orderBy(
			sql`case when ${seriesMembers.verified} then 0 else 1 end`,
			asc(seriesMembers.ordinal),
			sql`${films.year} asc nulls last`,
			asc(films.id)
		);
	return {
		id: s.id,
		name: s.name,
		complete: rows.length === s.memberCount,
		members: rows.map(({ ordinal, verified, sourceUrl, storyOrdinal, storySourceUrl, ...r }) => ({
			film: toSummary(r),
			ordinal: verified ? ordinal : null,
			sourceUrl: verified ? sourceUrl : null,
			storyOrdinal,
			storySourceUrl: storyOrdinal === null ? null : storySourceUrl
		}))
	};
}
