import { errorLabel } from '#lib/server/security.ts';
import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.ts';
import { filmLibraryState, getFilm } from '#lib/server/catalog/index.ts';
import { filmCollection, type FilmCollection } from '#lib/server/franchise/for-film.ts';
import { applyCache } from '#lib/seo.ts';
import type { FilmState } from '#lib/library-client.ts';

export const load: PageServerLoad = async ({ params, locals, setHeaders }) => {
	let film;
	let collection: FilmCollection | null = null;
	let state: FilmState = { watchlist: false, favorite: false, rating: null, watched: false };
	try {
		film = await getFilm(db, params.id.slice(0, 40));
		if (film)
			[state, collection] = await Promise.all([
				locals.user ? filmLibraryState(db, locals.user.id, film.id) : state,
				// A bonus row: the page stands without it.
				filmCollection(db, film.id, film.series, locals.user?.id).catch(() => null)
			]);
	} catch (e) {
		console.error('film failed', errorLabel(e));
		error(503, 'The catalog is temporarily unavailable.');
	}
	// Tier C and unknown ids look the same: not found.
	if (!film) error(404, 'Film not found');
	applyCache(setHeaders, locals);
	return { film, collection, state, signedIn: !!locals.user };
};
