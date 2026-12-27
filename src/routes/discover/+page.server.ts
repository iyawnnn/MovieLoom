import { error } from '@sveltejs/kit';
import { errorLabel } from '#lib/server/security.ts';
import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.ts';
import { browseFilms } from '#lib/server/catalog/index.ts';
import { findCategory, scopeOfCategory } from '#lib/server/discover/categories.ts';
import { applyCache } from '#lib/seo.ts';
import { DEFAULT_SORT, PAGE_SIZE, parseBrowse } from './params.ts';
import { facets } from './facets.server.ts';

const NO_FACETS = { genres: [], countries: [], languages: [], decades: [] } as Awaited<
	ReturnType<typeof facets>
>;

export const load: PageServerLoad = async ({ url, locals, setHeaders }) => {
	const params = parseBrowse(url.searchParams);
	const found = findCategory(params.category);
	if (params.category && !found) error(404, 'There is no such category');
	const scope = found ? scopeOfCategory(found, params.scope) : params.scope;
	const category = found && {
		id: found.id,
		title: found.title,
		reason: found.reason,
		/** The rule is for one kind only, so there is nothing to switch between. */
		fixed: !!found.kind,
		hidesWatched: !found.core && !!locals.user
	};
	try {
		const [result, options] = await Promise.all([
			browseFilms(db, {
				kind: scope,
				category: found,
				hideWatchedBy: locals.user?.id,
				genre: params.genre,
				decade: params.decade,
				country: params.country,
				language: params.language,
				sort: params.sort ?? (found ? undefined : DEFAULT_SORT),
				limit: PAGE_SIZE,
				offset: (params.page - 1) * PAGE_SIZE
			}),
			facets(db, { kind: scope })
		]);
		applyCache(setHeaders, locals);
		return {
			...result,
			scope,
			category,
			facets: options,
			params,
			pageSize: PAGE_SIZE,
			failed: false
		};
	} catch (e) {
		console.error('discover failed', errorLabel(e));
		applyCache(setHeaders, locals, true);
		return {
			films: [],
			total: 0,
			scope,
			category,
			facets: NO_FACETS,
			params,
			pageSize: PAGE_SIZE,
			failed: true
		};
	}
};
