import { errorLabel } from '#lib/server/security.ts';
import type { PageServerLoad } from './$types';
import { BLOB_PUBLIC_URL } from '$app/env/private';
import { db } from '#lib/server/db/index.ts';
import { browseFilms } from '#lib/server/catalog/index.ts';
import { applyCache, catalogOptions } from '#lib/seo.ts';
import { PAGE_SIZE, parseBrowse } from './params.ts';
import { facets } from './facets.server.ts';

const NO_FACETS = { genres: [], countries: [], languages: [], decades: [] } as Awaited<
	ReturnType<typeof facets>
>;

export const load: PageServerLoad = async ({ url, cookies, locals, setHeaders }) => {
	const o = catalogOptions(cookies, BLOB_PUBLIC_URL);
	const params = parseBrowse(url.searchParams);
	try {
		const [result, options] = await Promise.all([
			browseFilms(db, {
				...o,
				genre: params.genre,
				decade: params.decade,
				country: params.country,
				language: params.language,
				sort: params.sort,
				limit: PAGE_SIZE,
				offset: (params.page - 1) * PAGE_SIZE
			}),
			facets(db, o)
		]);
		applyCache(setHeaders, locals, o);
		return { ...result, facets: options, params, pageSize: PAGE_SIZE, failed: false };
	} catch (e) {
		console.error('browse failed', errorLabel(e));
		applyCache(setHeaders, locals, o, true);
		return { films: [], total: 0, facets: NO_FACETS, params, pageSize: PAGE_SIZE, failed: true };
	}
};
