import { errorLabel } from '#lib/server/security.ts';
import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.ts';
import { searchAll, type SearchResult } from '#lib/server/catalog/index.ts';
import { applyCache } from '#lib/seo.ts';

const PAGE = 24;

export const load: PageServerLoad = async ({ url, cookies, locals, setHeaders }) => {
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
	const page = Math.min(Math.max(Math.trunc(Number(url.searchParams.get('page'))) || 1, 1), 20);
	let result: SearchResult = { query: null, films: [], people: [], series: [], strong: false };
	let failed = false;
	if (q.length >= 2) {
		try {
			// Ask for one more than a page so "more results" is known without a second count query.
			result = await searchAll(db, q, { limit: PAGE + 1, offset: (page - 1) * PAGE });
		} catch (e) {
			failed = true;
			console.error('search failed', errorLabel(e));
		}
	}
	const hasMore = result.films.length > PAGE;
	applyCache(setHeaders, locals, { includeMature: cookies.get('ml_mature') === '1' }, failed);
	return {
		q,
		page,
		hasMore,
		films: result.films.slice(0, PAGE),
		people: result.people,
		series: result.series,
		strong: result.strong,
		failed
	};
};
