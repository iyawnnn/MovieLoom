import { errorLabel } from '#lib/server/security.ts';
import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.ts';
import {
	searchAll,
	searchFacets,
	type SearchFacets,
	type SearchOptions,
	type SearchResult
} from '#lib/server/catalog/index.ts';
import { findFranchises, type FranchiseHit } from '#lib/server/franchise/queries.ts';
import { applyCache, catalogOptions } from '#lib/seo.ts';
import { PAGE, parseSearch } from './params.ts';

export const load: PageServerLoad = async ({ url, cookies, locals, setHeaders }) => {
	const o = catalogOptions(cookies);
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
	const { page, ...filters } = parseSearch(url.searchParams);
	const opts: SearchOptions = { ...filters };
	let result: SearchResult = { query: null, films: [], people: [], series: [], strong: false };
	let facets: SearchFacets = { decades: [], genres: [] };
	let failed = false;
	let franchises: FranchiseHit[] = [];
	if (q.length >= 2) {
		try {
			// Ask for one more than a page so "more results" is known without a second count query.
			[result, franchises, facets] = await Promise.all([
				searchAll(db, q, { ...opts, limit: PAGE + 1, offset: (page - 1) * PAGE }),
				// Collections are a bonus: a failure here must not fail the search.
				page === 1 ? findFranchises(db, q, 4).catch((): FranchiseHit[] => []) : [],
				// So is the facet row: without it the filters just are not offered.
				searchFacets(db, q, opts).catch((): SearchFacets => ({ decades: [], genres: [] }))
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
		...filters,
		hasMore,
		facets,
		// Titles the viewer asked for are listed, but Mature artwork stays out of the shared cache unless they opted in.
		films: result.films
			.slice(0, PAGE)
			.map((f) =>
				f.mature && !o.includeMature ? { ...f, posterUrl: null, backdropUrl: null } : f
			),
		people: result.people,
		// A series that is the same franchise (same Wikidata id) is already listed as the franchise.
		series: result.series.filter((s) => !franchises.some((f) => f.wikidata === s.id)),
		franchises,
		strong: result.strong,
		failed
	};
};
