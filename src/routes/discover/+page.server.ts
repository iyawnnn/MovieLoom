import { error } from '@sveltejs/kit';
import { errorLabel } from '#lib/server/security.ts';
import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.ts';
import { browseFilms, getHeroDetails } from '#lib/server/catalog/index.ts';
import { findCategory } from '#lib/server/discover/categories.ts';
import { applyCache } from '#lib/seo.ts';
import { DEFAULT_SORT, filtersOf, PAGE_SIZE, parseBrowse } from './params.ts';
import { facets, type Facets } from './facets.server.ts';

const NO_FACETS: Facets = { genres: [], years: [], languages: [], rated: false };

export const load: PageServerLoad = async ({ url, locals, setHeaders }) => {
	const id = url.searchParams.get('category') ?? undefined;
	const found = findCategory(id);
	if (id && !found) error(404, 'There is no such category');
	const params = parseBrowse(url.searchParams, found?.kind);
	const category = found && {
		id: found.id,
		title: found.title,
		reason: found.reason,
		/** The rule is for one kind only, so there is nothing to switch between. */
		fixed: !!found.kind
	};
	/** A chart lists everything; anything else can leave out what this viewer has watched. */
	const canHide = !!locals.user && !found?.core;
	try {
		const [result, options] = await Promise.all([
			browseFilms(db, {
				...filtersOf(params),
				category: found,
				hideWatchedBy: params.watched ? undefined : locals.user?.id,
				sort: params.sort ?? (found ? undefined : DEFAULT_SORT),
				limit: PAGE_SIZE,
				offset: (params.page - 1) * PAGE_SIZE
			}),
			facets(db, params.scope)
		]);
		// The first title of the page is the large card. Without its text and trailer it is still a card.
		const top = result.films.at(0);
		const lead = top && (await getHeroDetails(db, [top.id]).catch(() => null))?.[top.id];
		applyCache(setHeaders, locals);
		return {
			...result,
			lead: lead ?? null,
			category,
			canHide,
			facets: options,
			params,
			pageSize: PAGE_SIZE,
			signedIn: !!locals.user,
			failed: false
		};
	} catch (e) {
		console.error('discover failed', errorLabel(e));
		applyCache(setHeaders, locals, true);
		return {
			films: [],
			total: 0,
			lead: null,
			category,
			canHide,
			facets: NO_FACETS,
			params,
			pageSize: PAGE_SIZE,
			signedIn: !!locals.user,
			failed: true
		};
	}
};
