// Discover's filters live in the URL so every view is shareable.
import { mainGenre } from '../../lib/genres';
import type { BrowseOptions, LengthKey } from '../../lib/server/catalog';
import { scopeOf } from '../../lib/media';
import type { MediaKind } from '../../lib/types';

/** One large card and 24 small ones: full rows of two, three and four. */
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
export const sortsFor = (kind: MediaKind) =>
	SORTS.filter(([k]) => k !== 'seasons' || kind === 'show');
/** What a page without ?sort shows. A category page without one keeps the category's own order. */
export const DEFAULT_SORT = 'popular';

/** Decades are offered back to this year; everything older is one choice. */
export const OLDEST_DECADE = 1970;
export const RATINGS = [8, 7, 6, 5];
/** A film's length is its running time; a show's is how many seasons there are. */
export const LENGTHS: Record<MediaKind, [LengthKey, string][]> = {
	film: [
		['under-90', 'Under 1h 30m'],
		['90-120', '1h 30m to 2h'],
		['120-150', '2h to 2h 30m'],
		['over-150', 'Over 2h 30m']
	],
	show: [
		['mini', 'Miniseries'],
		['1-2', '1 or 2 seasons'],
		['3-5', '3 to 5 seasons'],
		['6-plus', '6 seasons or more']
	]
};

export interface BrowseParams {
	/** `type=tv`; films without it. */
	scope: MediaKind;
	/** A home category's id; the page checks that it exists. */
	category?: string;
	/** One of MAIN_GENRES, or a catalog label from an older link. */
	genre?: string;
	/** `year=2024`, `year=1990s` or `year=before-1970`. */
	year?: number;
	decade?: number;
	before?: number;
	/** At least this TMDB score. */
	rating?: number;
	/** TMDB's code for the original language. */
	language?: string;
	length?: LengthKey;
	/** Not offered any more; an older link still works, and the page shows that it is on. */
	country?: string;
	sort?: BrowseOptions['sort'];
	/** `watched=1`: a signed-in viewer wants to see what they have watched as well. */
	watched?: boolean;
	page: number;
}

const text = (v: string | null) => (v && v.length <= 60 ? v : undefined);
const between = (n: number) => (Number.isInteger(n) && n >= 1880 && n <= 2100 ? n : undefined);

/** `fixed`: the kind a category is limited to, whatever the address says. */
export function parseBrowse(q: URLSearchParams, fixed?: MediaKind): BrowseParams {
	const page = Math.trunc(Number(q.get('page')));
	const asked = scopeOf(q.get('type'));
	const scope = fixed ?? (asked === 'all' ? 'film' : asked);
	const [, year, s] = /^(\d{4})(s?)$/.exec(q.get('year') ?? '') ?? [];
	const genre = text(q.get('genre'));
	const rating = Number(q.get('rating'));
	return {
		scope,
		category: text(q.get('category')),
		genre: genre && (mainGenre(genre) ?? genre),
		year: year && !s ? between(Number(year)) : undefined,
		// `decade=1990` is how the address was written before there was a year filter.
		decade: between(year && s ? Number(year) : Number(q.get('decade') || NaN)),
		before: q.get('year') === `before-${OLDEST_DECADE}` ? OLDEST_DECADE : undefined,
		rating: RATINGS.includes(rating) ? rating : undefined,
		language: text(q.get('language')),
		length: LENGTHS[scope].find(([k]) => k === q.get('length'))?.[0],
		country: text(q.get('country')),
		sort: sortsFor(scope).find(([k]) => k === q.get('sort'))?.[0],
		watched: q.get('watched') === '1' || undefined,
		page: page >= 1 && page <= 1000 ? page : 1
	};
}

/** The conditions of a view without its order and page: what the list, its count and "Pick one for me" share. */
export const filtersOf = ({ scope, ...p }: BrowseParams) => ({
	kind: scope,
	genre: p.genre,
	year: p.year,
	decade: p.decade,
	before: p.before,
	rating: p.rating,
	language: p.language,
	length: p.length,
	country: p.country
});
