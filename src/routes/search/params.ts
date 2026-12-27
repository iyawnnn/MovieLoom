import { scopeOf } from '../../lib/media';

// Search filters live in the URL so every view is shareable.
export const PAGE = 24;
export const SORTS = ['relevance', 'newest', 'rating', 'oldest'] as const;

/** Filters live in the URL (type, decade, genre, sort, page) and run in SQL before the page is cut. */
export function parseSearch(params: URLSearchParams) {
	const decade = Math.trunc(Number(params.get('decade')));
	const genre = (params.get('genre') ?? '').trim().slice(0, 80);
	const person = params.get('person') ?? '';
	const kind = scopeOf(params.get('type'));
	const sort = SORTS.find((s) => s === params.get('sort')) ?? 'relevance';
	const page = Math.min(Math.max(Math.trunc(Number(params.get('page'))) || 1, 1), 20);
	return {
		kind,
		decade: decade >= 1800 && decade <= 2100 ? decade : undefined,
		genre: genre || undefined,
		/** A credited person's id, or `name` for an exact full name (see personHref). */
		person: /^(?:name|[QT]\d{1,12})$/.test(person) ? person : undefined,
		sort,
		page
	};
}
