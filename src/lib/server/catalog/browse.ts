import { and, asc, count, desc, sql, type SQL } from 'drizzle-orm';
import type { FilmSummary } from '../../types';
import { films } from '../db/schema';
import type { Db } from '../db/types';
import { categoryOrder, categoryWhere, type Category } from '../discover/categories';
import { RELEASE } from '../discover/concepts';
import {
	clampLimit,
	clampOffset,
	summaryCols,
	toSummary,
	visible,
	type CatalogOptions
} from './common';
import { popularScore, ratingVotesCol, weightedRating } from './quality';

export type BrowseSort = 'popular' | 'new' | 'top' | 'upcoming' | 'seasons' | 'year-asc' | 'title';

// An average is trusted from this many votes on; below it a film sorts after every film that has them.
const MIN_VOTES = 100;
const ORDER: Record<BrowseSort, SQL[]> = {
	popular: [desc(popularScore)],
	// Out already, latest first; films without a full release date follow by year, and unreleased ones close the list.
	new: [
		sql`(coalesce(${films.releaseDate}, make_date(${films.year}, 1, 1)) > current_date) asc nulls last`,
		sql`${films.releaseDate} desc nulls last`,
		sql`${films.year} desc nulls last`
	],
	top: [
		sql`(coalesce(${ratingVotesCol}, 0) >= ${MIN_VOTES}) desc`,
		sql`${weightedRating} desc nulls last`
	],
	upcoming: [sql`${films.releaseDate} asc`, desc(popularScore)],
	/** Shows only: the longest-running first. */
	seasons: [
		sql`(select d.seasons from show_details d where d.film_id = films.id) desc nulls last`,
		desc(popularScore)
	],
	'year-asc': [sql`${films.year} asc nulls last`],
	title: [asc(films.titleOriginal)]
};

export interface BrowseOptions extends CatalogOptions {
	genre?: string;
	/** First year of the decade, e.g. 1980. */
	decade?: number;
	country?: string;
	language?: string;
	/** A home category: its own rule, and its own order unless `sort` is given. `hideWatchedBy` applies only here. */
	category?: Category;
	sort?: BrowseSort;
	limit?: number;
	offset?: number;
}

export async function browseFilms(
	db: Db,
	o: BrowseOptions = {}
): Promise<{ films: FilmSummary[]; total: number }> {
	const where: SQL[] = [o.category ? categoryWhere(o, o.category) : visible(o)];
	if (o.sort === 'upcoming') where.push(RELEASE.upcoming());
	if (o.genre) where.push(sql`${o.genre} = any(${films.genres})`);
	if (o.country) where.push(sql`${o.country} = any(${films.countries})`);
	if (o.language) where.push(sql`${o.language} = any(${films.languages})`);
	if (Number.isInteger(o.decade)) {
		const d = o.decade!;
		where.push(sql`${films.year} >= ${d} and ${films.year} < ${d + 10}`);
	}
	const cond = and(...where);
	const order = o.category && !o.sort ? categoryOrder(o.category) : ORDER[o.sort ?? 'popular'];
	const [rows, [{ n }]] = await Promise.all([
		db
			.select(summaryCols)
			.from(films)
			.where(cond)
			.orderBy(...order, asc(films.id))
			.limit(clampLimit(o.limit))
			.offset(clampOffset(o.offset)),
		db.select({ n: count() }).from(films).where(cond)
	]);
	return { films: rows.map((r) => toSummary(r)), total: n };
}
