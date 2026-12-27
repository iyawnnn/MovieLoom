import { errorLabel } from '#lib/server/security.ts';
import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.ts';
import { applyCache } from '#lib/seo.ts';
import { getCollection, partsOf } from '#lib/server/franchise/collections.ts';
import { franchiseAbout, franchiseTitle, LEAD_FILM } from '#lib/server/franchise/featured.ts';
import { getFranchise, type FranchiseCard } from '#lib/server/franchise/queries.ts';

export const load: PageServerLoad = async ({ params, locals, setHeaders }) => {
	const slug = params.slug.slice(0, 80);
	let franchise;
	let parts: FranchiseCard[] = [];
	try {
		// A sourced file first; any other address is a TMDB collection, named by the id at its end.
		franchise = await getFranchise(db, slug, {}, locals.user?.id);
		if (franchise)
			// A bonus row: the page stands without it.
			parts = await partsOf(db, slug, locals.user?.id).catch(() => []);
		else franchise = await getCollection(db, slug, locals.user?.id);
	} catch (e) {
		console.error('franchise failed', errorLabel(e));
		error(503, 'Franchise data is temporarily unavailable.');
	}
	if (!franchise) error(404, 'Franchise not found');
	applyCache(setHeaders, locals);
	return {
		franchise: {
			...franchise,
			name: franchiseTitle(franchise),
			description: franchiseAbout(franchise),
			backdropUrl:
				franchise.backdropUrl ??
				franchise.entries.find((e) => e.film && e.film.id === LEAD_FILM[franchise.slug])?.film
					?.backdropUrl ??
				null,
			related: franchise.related.map((r) => ({ ...r, name: franchiseTitle(r) }))
		},
		parts
	};
};
