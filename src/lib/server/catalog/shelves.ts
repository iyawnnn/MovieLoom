// Home shelves. Each shelf is a query over catalog data with a reason derived from that data: nothing is hand-picked.
import { and, asc, desc, eq, ilike, sql, type SQL } from 'drizzle-orm';
import { genreLabel } from '../../genres';
import type { FilmSummary, Shelf } from '../../types';
import { canon, films, series, seriesMembers } from '../db/schema';
import type { Db } from '../db/types';
import {
	MAX_LIMIT,
	posterFirst,
	summaryCols,
	toSummary,
	visible,
	type CatalogOptions
} from './common';

export type ShelfOptions = CatalogOptions;

const TOP_DECADES = 3;
const TOP_GENRES = 3;
const slug = (s: string) =>
	s
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '');

export async function getHomeShelves(db: Db, o: ShelfOptions = {}): Promise<Shelf[]> {
	const vis = visible(o);
	const pick = async (where: SQL | undefined, order: SQL[], joinCanon = false) => {
		const base = db.select(summaryCols).from(films);
		const q = joinCanon ? base.innerJoin(canon, eq(canon.filmId, films.id)) : base;
		const rows = await q
			.where(and(vis, where))
			.orderBy(...order, asc(films.id))
			.limit(MAX_LIMIT);
		return rows.map((r) => toSummary(r));
	};
	const shelves: (Shelf & { films: FilmSummary[] })[] = [];
	const add = (id: string, title: string, reason: string, list: FilmSummary[]) =>
		list.length && shelves.push({ id, title, reason, films: list });

	add(
		'recent',
		'Recently added',
		'The most recent additions to the catalog, newest first.',
		await pick(undefined, [desc(films.createdAt)])
	);

	const decades = await db
		.select({ d: sql<number>`(${films.year} / 10) * 10`, n: sql<number>`count(*)::int` })
		.from(films)
		.where(and(vis, sql`${films.year} is not null`))
		.groupBy(sql`1`)
		.orderBy(desc(sql`2`), desc(sql`1`))
		.limit(TOP_DECADES);
	for (const { d, n } of decades) {
		add(
			`decade-${d}`,
			`The ${d}s`,
			`${n} films from ${d} to ${d + 9}, one of the best-covered decades in the catalog.`,
			await pick(sql`${films.year} >= ${d} and ${films.year} < ${d + 10}`, [
				posterFirst,
				asc(films.year)
			])
		);
	}

	const genres = await db
		.select({ g: sql<string>`g`, n: sql<number>`count(*)::int` })
		.from(sql`${films}, unnest(${films.genres}) as g`)
		.where(vis)
		.groupBy(sql`g`)
		.orderBy(desc(sql`2`), asc(sql`g`))
		.limit(TOP_GENRES);
	for (const { g, n } of genres) {
		add(
			`genre-${slug(g)}`,
			genreLabel(g),
			`${n} films tagged ${genreLabel(g)}, one of the most-populated genres in the catalog.`,
			await pick(sql`${g} = any(${films.genres})`, [
				posterFirst,
				sql`${films.year} desc nulls last`
			])
		);
	}

	add(
		'award',
		'Award-recognised',
		'Films whose cited source records an award or nomination.',
		await pick(
			ilike(canon.reason, '%award%'),
			[posterFirst, sql`${films.year} desc nulls last`],
			true
		)
	);
	add(
		'canon',
		'Canon',
		'Films named by the canon lists we track, each with a cited source.',
		await pick(undefined, [posterFirst, sql`${films.year} desc nulls last`], true)
	);

	// The series with the most source-verified members, in its verified order.
	const [top] = await db
		.select({ id: series.id, name: series.name, n: sql<number>`count(*)::int` })
		.from(series)
		.innerJoin(seriesMembers, eq(seriesMembers.seriesId, series.id))
		.innerJoin(films, eq(films.id, seriesMembers.filmId))
		.where(and(vis, eq(seriesMembers.verified, true)))
		.groupBy(series.id, series.name)
		.having(sql`count(*) >= 2`)
		.orderBy(desc(sql`count(*)`), asc(series.id))
		.limit(1);
	if (top) {
		const rows = await db
			.select(summaryCols)
			.from(seriesMembers)
			.innerJoin(films, eq(films.id, seriesMembers.filmId))
			.where(and(vis, eq(seriesMembers.seriesId, top.id), eq(seriesMembers.verified, true)))
			.orderBy(asc(seriesMembers.ordinal), asc(films.id))
			.limit(MAX_LIMIT);
		add(
			`series-${slug(top.id)}`,
			top.name,
			`${top.n} films in a source-verified viewing order.`,
			rows.map((r) => toSummary(r))
		);
	}
	return shelves;
}
