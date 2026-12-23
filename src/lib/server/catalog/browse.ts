import { and, asc, count, desc, sql, type SQL } from 'drizzle-orm';
import type { FilmSummary } from '../../types';
import { films } from '../db/schema';
import type { Db } from '../db/types';
import {
	clampLimit,
	clampOffset,
	summaryCols,
	toSummary,
	visible,
	type CatalogOptions
} from './common';

export interface BrowseOptions extends CatalogOptions {
	genre?: string;
	/** First year of the decade, e.g. 1980. */
	decade?: number;
	country?: string;
	language?: string;
	sort?: 'recent' | 'year-desc' | 'year-asc' | 'title';
	limit?: number;
	offset?: number;
}

export async function browseFilms(
	db: Db,
	o: BrowseOptions = {}
): Promise<{ films: FilmSummary[]; total: number }> {
	const where: SQL[] = [visible(o)];
	if (o.genre) where.push(sql`${o.genre} = any(${films.genres})`);
	if (o.country) where.push(sql`${o.country} = any(${films.countries})`);
	if (o.language) where.push(sql`${o.language} = any(${films.languages})`);
	if (Number.isInteger(o.decade)) {
		const d = o.decade!;
		where.push(sql`${films.year} >= ${d} and ${films.year} < ${d + 10}`);
	}
	const cond = and(...where);
	const order =
		o.sort === 'year-desc'
			? [sql`${films.year} desc nulls last`]
			: o.sort === 'year-asc'
				? [sql`${films.year} asc nulls last`]
				: o.sort === 'title'
					? [asc(films.titleOriginal)]
					: o.sort === 'recent'
						? [desc(films.createdAt)]
						: [sql`${films.year} asc nulls last`]; // default: chronological, stable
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
	return { films: rows.map((r) => toSummary(r, o.imageBase)), total: n };
}
