import { errorLabel } from '#lib/server/security.ts';
import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.ts';
import { browseFilms } from '#lib/server/catalog/index.ts';
import { applyCache } from '#lib/seo.ts';
import { DEFAULT_SORT, PAGE_SIZE, parseBrowse } from './params.ts';
import { facets } from './facets.server.ts';

const NO_FACETS = { genres: [], countries: [], languages: [], decades: [] } as Awaited<
	ReturnType<typeof facets>
>;

export const load: PageServerLoad = async ({ url, locals, setHeaders }) => {
	const params = parseBrowse(url.searchParams);
	try {
		const [result, options] = await Promise.all([
			browseFilms(db, {
				genre: params.genre,
				decade: params.decade,
				country: params.country,
				language: params.language,
				sort: params.sort ?? DEFAULT_SORT,
				limit: PAGE_SIZE,
				offset: (params.page - 1) * PAGE_SIZE
			}),
			facets(db, {})
		]);
		applyCache(setHeaders, locals);
		return { ...result, facets: options, params, pageSize: PAGE_SIZE, failed: false };
	} catch (e) {
		console.error('browse failed', errorLabel(e));
		applyCache(setHeaders, locals, true);
		return { films: [], total: 0, facets: NO_FACETS, params, pageSize: PAGE_SIZE, failed: true };
	}
};
