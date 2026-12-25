import { errorLabel } from '#lib/server/security.ts';
import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.ts';
import { filmLibraryState, getFilm } from '#lib/server/catalog/index.ts';
import { applyCache, catalogOptions } from '#lib/seo.ts';
import type { FilmState } from '#lib/library-client.ts';

export const load: PageServerLoad = async ({ params, cookies, locals, setHeaders }) => {
	const o = catalogOptions(cookies);
	let film;
	let state: FilmState = { watchlist: false, favorite: false, rating: null, watched: false };
	try {
		film = await getFilm(db, params.id.slice(0, 40), o);
		if (film && locals.user) {
			state = await filmLibraryState(db, locals.user.id, film.id);
		}
	} catch (e) {
		console.error('film failed', errorLabel(e));
		error(503, 'The catalog is temporarily unavailable.');
	}
	// Tier C and unknown ids look the same: not found.
	if (!film) error(404, 'Film not found');
	applyCache(setHeaders, locals, o);
	return { film, state, signedIn: !!locals.user };
};
