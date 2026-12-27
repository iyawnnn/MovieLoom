// Discover's filters live in the URL so every view is shareable.
import { scopeOf } from '../../lib/media';
import type { BrowseOptions } from '../../lib/server/catalog';
import type { MediaScope } from '../../lib/types';

/** Five rows of five on a desktop. */
export const PAGE_SIZE = 25;
export const SORTS = [
	['popular', 'Popular'],
	['new', 'New Releases'],
	['top', 'Top Rated'],
	['upcoming', 'Upcoming'],
	['seasons', 'Most seasons'],
	['year-asc', 'Oldest first'],
	['title', 'Title A to Z']
] as const;
/** The orders that make sense for what is listed: only a show has seasons. */
export const sortsFor = (scope: MediaScope) =>
	SORTS.filter(([k]) => k !== 'seasons' || scope === 'show');
/** What a page without ?sort shows. A category page without one keeps the category's own order. */
export const DEFAULT_SORT = 'popular';

export interface BrowseParams {
	/** `type=movies` or `type=tv`; both without it. */
	scope: MediaScope;
	/** A home category's id; the page checks that it exists. */
	category?: string;
	genre?: string;
	decade?: number;
	country?: string;
	language?: string;
	sort?: BrowseOptions['sort'];
	page: number;
}

const text = (v: string | null) => (v && v.length <= 60 ? v : undefined);

export function parseBrowse(q: URLSearchParams): BrowseParams {
	const decade = Number(q.get('decade'));
	const page = Math.trunc(Number(q.get('page')));
	const scope = scopeOf(q.get('type'));
	const sort = sortsFor(scope).find(([k]) => k === q.get('sort'))?.[0];
	return {
		scope,
		category: text(q.get('category')),
		genre: text(q.get('genre')),
		country: text(q.get('country')),
		language: text(q.get('language')),
		decade: Number.isInteger(decade) && decade >= 1880 && decade <= 2100 ? decade : undefined,
		sort,
		page: page >= 1 && page <= 1000 ? page : 1
	};
}
