// Home shelves. Each shelf is a query over catalog data with a reason derived from that data: nothing is hand-picked.
import { and, asc, desc, eq, ilike, sql, type SQL } from 'drizzle-orm';
import { genreLabel } from '../../genres';
import type { FilmSummary, Shelf } from '../../types';
import { canon, films, series, seriesMembers } from '../db/schema';
import {
	CATEGORIES,
	CORE_IDS,
	SECONDARY_SHOWN,
	categoryPlaces,
	findCategory,
	loadCategory
} from '../discover/categories';
import { chooseShelves, type Profile } from '../personal/model';
import type { Db } from '../db/types';
import {
	MAX_LIMIT,
	backdropKey,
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

/** First page of shelves the home page renders itself; the rest load as the visitor scrolls. */
export const HOME_FIRST_PAGE = 4;
/** Shelves per progressive-load request (the endpoint enforces it). */
export const SHELF_PAGE_MAX = 4;

interface PlanItem {
	id: string;
	title: string;
	reason: string;
	variant: 'landscape' | 'poster';
	load: () => Promise<FilmSummary[]>;
}

/**
 * The home shelves in order, as a plan: the cheap lookups (decades, genres, series) run now, the film queries only when a
 * shelf is asked for, so a page of shelves costs a page of queries.
 */
async function planHomeShelves(db: Db, o: ShelfOptions): Promise<PlanItem[]> {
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
	const plan: PlanItem[] = [];
	// Landscape shelves put films with a backdrop first, poster shelves films with a poster first.
	const wide = [sql`(${backdropKey}) is null`, posterFirst, sql`${films.year} desc nulls last`];
	const tall = [posterFirst, sql`${films.year} desc nulls last`];

	// Discovery categories: each is a rule over evidence (see discover/categories.ts). One short of its minimum and the row is
	// dropped, so a quiet week shows fewer rows rather than weak ones.
	for (const c of CATEGORIES)
		plan.push({
			id: c.id,
			title: c.title,
			reason: c.reason,
			variant: c.variant,
			load: async () => {
				const rows = await loadCategory(db, o, c);
				return rows.length >= c.min ? rows : [];
			}
		});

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
	if (top)
		plan.push({
			id: `series-${slug(top.id)}`,
			title: top.name,
			reason: `${top.n} films in a source-verified viewing order.`,
			variant: 'poster',
			load: async () =>
				(
					await db
						.select(summaryCols)
						.from(seriesMembers)
						.innerJoin(films, eq(films.id, seriesMembers.filmId))
						.where(and(vis, eq(seriesMembers.seriesId, top.id), eq(seriesMembers.verified, true)))
						.orderBy(asc(seriesMembers.ordinal), asc(films.id))
						.limit(MAX_LIMIT)
				).map((r) => toSummary(r))
		});

	plan.push(
		{
			id: 'award',
			title: 'Award-recognised',
			reason: 'Films whose cited source records an award or nomination.',
			variant: 'poster',
			load: () => pick(ilike(canon.reason, '%award%'), tall, true)
		},
		{
			id: 'canon',
			title: 'On curated film lists',
			reason: 'Films named by the canon lists we track, each with a cited source.',
			variant: 'landscape',
			load: () => pick(undefined, wide, true)
		}
	);

	const genres = await db
		.select({ g: sql<string>`g`, n: sql<number>`count(*)::int` })
		.from(sql`${films}, unnest(${films.genres}) as g`)
		.where(vis)
		.groupBy(sql`g`)
		.orderBy(desc(sql`2`), asc(sql`g`))
		.limit(TOP_GENRES);
	for (const { g, n } of genres)
		plan.push({
			id: `genre-${slug(g)}`,
			title: genreLabel(g),
			reason: `${n} films tagged ${genreLabel(g)}, one of the most-populated genres in the catalog.`,
			variant: 'landscape',
			load: () => pick(sql`${g} = any(${films.genres})`, wide)
		});

	const decades = await db
		.select({ d: sql<number>`(${films.year} / 10) * 10`, n: sql<number>`count(*)::int` })
		.from(films)
		.where(and(vis, sql`${films.year} is not null`))
		.groupBy(sql`1`)
		.orderBy(desc(sql`2`), desc(sql`1`))
		.limit(TOP_DECADES);
	for (const { d, n } of decades)
		plan.push({
			id: `decade-${d}`,
			title: `The ${d}s`,
			reason: `${n} films from ${d} to ${d + 9}, one of the best-covered decades in the catalog.`,
			variant: 'poster',
			load: () =>
				pick(sql`${films.year} >= ${d} and ${films.year} < ${d + 10}`, [
					posterFirst,
					asc(films.year)
				])
		});
	return plan;
}

/**
 * Home shelves `from` (inclusive) to `to` (exclusive) of the plan. Empty shelves are dropped, so a page can hold fewer than
 * asked for; `next` is where the following page starts, or null when the plan is exhausted.
 */
export async function getHomeShelvesPage(
	db: Db,
	o: ShelfOptions = {},
	from = 0,
	to = HOME_FIRST_PAGE
): Promise<{ shelves: Shelf[]; next: number | null }> {
	const plan = await planHomeShelves(db, o);
	const start = Math.max(0, Math.trunc(from) || 0);
	const end = Math.min(plan.length, Math.max(Math.trunc(to) || 0, start + 1));
	const slice = plan.slice(start, end);
	const loaded = await Promise.all(slice.map((p) => p.load()));
	return {
		shelves: slice.flatMap((p, i) =>
			loaded[i].length
				? [{ id: p.id, title: p.title, reason: p.reason, variant: p.variant, films: loaded[i] }]
				: []
		),
		next: end < plan.length ? end : null
	};
}

/**
 * The ids of the home page's discovery rows, in order: trending, new and top rated open the page, a few of the other rows follow
 * and Coming Soon closes it. Viewers with a taste profile get the rows closest to it first; everyone else gets a daily rotation, so no visit
 * shows every row and two days differ.
 */
export function homeOrder(profile: Profile | null, day: string): string[] {
	const secondary = CATEGORIES.filter((c) => !CORE_IDS.includes(c.id));
	const chosen = chooseShelves(
		secondary.map((c) => c.id),
		Object.fromEntries(secondary.map((c) => [c.id, c.facets ?? []])),
		profile,
		day,
		SECONDARY_SHOWN
	);
	return [...CORE_IDS.slice(0, -1), ...chosen, ...CORE_IDS.slice(-1)];
}

/** Home discovery rows by id, `from` to `to` of `order` (ids that are not categories are ignored). */
export async function getHomeRows(
	db: Db,
	o: ShelfOptions,
	order: string[],
	from: number,
	to: number
): Promise<{ shelves: Shelf[]; next: number | null }> {
	const known = order.filter((id) => findCategory(id));
	const slice = known.slice(Math.max(0, from), Math.max(0, to));
	const loaded = await Promise.all(
		slice.map(async (id) => {
			const c = findCategory(id)!;
			// One more than a row holds, to know whether "See all" has anything to add.
			const [rows, places] = await Promise.all([
				loadCategory(db, o, c, new Date(), MAX_LIMIT + 1),
				id === 'trending' ? categoryPlaces(db, o, c) : null
			]);
			if (rows.length < c.min) return [];
			const row: Shelf = {
				id: c.id,
				title: c.title,
				reason: c.reason,
				variant: c.variant,
				films: rows.slice(0, MAX_LIMIT)
			};
			if (rows.length > MAX_LIMIT) row.more = true;
			if (places) row.places = Object.fromEntries(row.films.map((f) => [f.id, places.get(f.id)!]));
			return [row];
		})
	);
	return { shelves: loaded.flat(), next: to < known.length ? to : null };
}

/** Every home shelf at once (tests and small catalogs). The page itself uses getHomeShelvesPage. */
export async function getHomeShelves(db: Db, o: ShelfOptions = {}): Promise<Shelf[]> {
	return (await getHomeShelvesPage(db, o, 0, 1000)).shelves;
}
