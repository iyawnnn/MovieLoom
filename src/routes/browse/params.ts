// Browse filters live in the URL so every view is shareable.
import type { BrowseOptions } from '../../lib/server/catalog';

export const PAGE_SIZE = 24;
export const SORTS = [
	['year-asc', 'Oldest first'],
	['year-desc', 'Newest first'],
	['title', 'Title A to Z'],
	['recent', 'Recently added']
] as const;

export interface BrowseParams {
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
	const sort = SORTS.find(([k]) => k === q.get('sort'))?.[0];
	return {
		genre: text(q.get('genre')),
		country: text(q.get('country')),
		language: text(q.get('language')),
		decade: Number.isInteger(decade) && decade >= 1880 && decade <= 2100 ? decade : undefined,
		sort,
		page: page >= 1 && page <= 1000 ? page : 1
	};
}
