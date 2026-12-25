import { errorLabel } from '#lib/server/security.ts';
import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.ts';
import { searchAll, type SearchResult } from '#lib/server/catalog/index.ts';
import { findFranchises, type FranchiseHit } from '#lib/server/franchise/queries.ts';
import { applyCache, catalogOptions } from '#lib/seo.ts';

const PAGE = 24;

export const load: PageServerLoad = async ({ url, cookies, locals, setHeaders }) => {
	const o = catalogOptions(cookies);
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
	const page = Math.min(Math.max(Math.trunc(Number(url.searchParams.get('page'))) || 1, 1), 20);
	let result: SearchResult = { query: null, films: [], people: [], series: [], strong: false };
	let failed = false;
	let franchises: FranchiseHit[] = [];
	if (q.length >= 2) {
		try {
			// Ask for one more than a page so "more results" is known without a second count query.
			[result, franchises] = await Promise.all([
				searchAll(db, q, { limit: PAGE + 1, offset: (page - 1) * PAGE }),
				// Collections are a bonus: a failure here must not fail the search.
				page === 1 ? findFranchises(db, q, 4).catch((): FranchiseHit[] => []) : []
			]);
		} catch (e) {
			failed = true;
			console.error('search failed', errorLabel(e));
		}
	}
	const hasMore = result.films.length > PAGE;
	applyCache(setHeaders, locals, o, failed);
	return {
		q,
		page,
		hasMore,
		// Titles the viewer asked for are listed, but Mature artwork stays out of the shared cache unless they opted in.
		films: result.films
			.slice(0, PAGE)
			.map((f) =>
				f.mature && !o.includeMature ? { ...f, posterUrl: null, backdropUrl: null } : f
			),
		people: result.people,
		series: result.series,
		franchises,
		strong: result.strong,
		failed
	};
};
