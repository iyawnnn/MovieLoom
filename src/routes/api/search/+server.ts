import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '#lib/server/db/index.ts';
import {
	getHeroDetails,
	searchAll,
	searchFacets,
	type SearchFacets,
	type HeroDetail
} from '#lib/server/catalog/index.ts';
import { findCollections } from '#lib/server/franchise/collections.ts';
import { franchiseTitle } from '#lib/server/franchise/featured.ts';
import { findFranchises } from '#lib/server/franchise/queries.ts';
import { allow } from '#lib/server/ratelimit.ts';
import { errorLabel } from '#lib/server/security.ts';
import { PAGE, parseSearch } from '../../search/params.ts';

/**
 * One page of live search. Our database only: no provider and no model is called, so typing costs nothing outside. Nothing
 * here depends on the viewer, so the edge answers repeated queries.
 */
export const GET: RequestHandler = async ({ url, getClientAddress }) => {
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
	if (q.length < 2) error(400, 'Type at least two characters');
	if (!allow(`search:${getClientAddress()}`, 60, 10_000)) error(429, 'Slow down');
	const { page, ...filters } = parseSearch(url.searchParams);
	try {
		// Ask for one more than a page so "more results" is known without a second count query.
		const [result, franchises, facets] = await Promise.all([
			searchAll(db, q, { ...filters, limit: PAGE + 1, offset: (page - 1) * PAGE }),
			// Collections and filters are a bonus: a failure there must not fail the search.
			page === 1 && !filters.person
				? Promise.all([
						findFranchises(db, q, 4)
							.then((hits) => hits.map((f) => ({ ...f, name: franchiseTitle(f) })))
							.catch(() => []),
						findCollections(db, q).catch(() => [])
					]).then((x) => x.flat())
				: [],
			searchFacets(db, q, filters).catch((): SearchFacets => ({ decades: [], genres: [] }))
		]);
		// The first film gets the large card only when its title really matches, on an unfiltered first page.
		const top = result.films[0];
		const leads =
			!!top &&
			page === 1 &&
			filters.sort === 'relevance' &&
			!filters.genre &&
			filters.decade === undefined &&
			!filters.person &&
			['exact', 'prefix', 'words'].includes(top.match);
		const best: HeroDetail | null = leads
			? await getHeroDetails(db, [top.id])
					.then((d) => d[top.id] ?? null)
					.catch(() => null)
			: null;
		return json(
			{
				films: result.films.slice(0, PAGE),
				hasMore: result.films.length > PAGE,
				best,
				people: result.people,
				// A series that is the same franchise (same Wikidata id, or the same name) is already listed as the franchise.
				series: result.series.filter(
					(s) =>
						!franchises.some(
							(f) => f.wikidata === s.id || f.name.toLowerCase() === s.name.toLowerCase()
						)
				),
				franchises,
				facets,
				person: result.person
			},
			{
				headers: { 'cache-control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600' }
			}
		);
	} catch (e) {
		console.error('search failed', errorLabel(e));
		error(503, 'Search is unavailable');
	}
};
