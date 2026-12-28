// Home shelves. Each shelf is a query over catalog data with a reason derived from that data: nothing is hand-picked.
import { TYPE_PARAM } from '../../media';
import type { MediaScope, Shelf } from '../../types';
import {
	CATEGORIES,
	CORE_IDS,
	SECONDARY_SHOWN,
	findCategory,
	loadCategory
} from '../discover/categories';
import { chooseShelves, type Profile } from '../personal/model';
import type { Db } from '../db/types';
import { MAX_LIMIT, type CatalogOptions } from './common';

export type ShelfOptions = CatalogOptions;

/** First page of shelves the home page renders itself; the rest load as the visitor scrolls. */
export const HOME_FIRST_PAGE = 4;
/** Shelves per progressive-load request (the endpoint enforces it). */
export const SHELF_PAGE_MAX = 4;

/**
 * The ids of the home page's discovery rows, in order: trending, new and top rated open the page, a few of the other rows follow
 * and Coming Soon closes it. A page of both kinds takes half its rotating rows from each, in turn. Viewers with a taste profile get the rows closest to it first; everyone else gets a daily rotation, so no visit
 * shows every row and two days differ.
 */
export function homeOrder(
	profile: Profile | null,
	day: string,
	scope: MediaScope = 'film'
): string[] {
	const choose = (kind: MediaScope, n: number) => {
		const from = CATEGORIES.filter(
			(c) => !CORE_IDS.includes(c.id) && (c.kind ? c.kind === kind : scope !== 'all')
		);
		return chooseShelves(
			from.map((c) => c.id),
			Object.fromEntries(from.map((c) => [c.id, c.facets ?? []])),
			profile,
			day,
			n
		);
	};
	const half = SECONDARY_SHOWN / 2;
	const shows = scope === 'all' ? choose('show', half) : [];
	const chosen =
		scope === 'all'
			? choose('film', half).flatMap((id, i) => [id, shows[i]])
			: choose(scope, SECONDARY_SHOWN);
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
			// Trending on a page of both kinds fills three rows: a Top 10 of each and the rest.
			const holds = o.kind === 'all' && id === 'trending' ? MAX_LIMIT * 2 : MAX_LIMIT;
			// One more than a row holds, to know whether "See all" has anything to add.
			const rows = await loadCategory(db, o, c, new Date(), holds + 1);
			if (rows.length < c.min) return [];
			const row: Shelf = {
				id: c.id,
				title: c.title,
				reason: c.reason,
				variant: c.variant,
				films: rows.slice(0, holds)
			};
			const type = c.kind ? null : TYPE_PARAM[o.kind ?? 'film'];
			if (rows.length > holds) row.more = `/discover?category=${id}${type ? `&type=${type}` : ''}`;
			return [row];
		})
	);
	return { shelves: loaded.flat(), next: to < known.length ? to : null };
}
