import { errorLabel } from '#lib/server/security.ts';
import { error } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import type { PageServerLoad } from './$types';
import { BLOB_PUBLIC_URL } from '$app/env/private';
import { db } from '#lib/server/db/index.ts';
import { getFilm } from '#lib/server/catalog/index.ts';
import { library, watchEvents } from '#lib/server/db/schema.ts';
import { applyCache, catalogOptions } from '#lib/seo.ts';
import type { FilmState } from '#lib/library-client.ts';

export const load: PageServerLoad = async ({ params, cookies, locals, setHeaders }) => {
	const o = catalogOptions(cookies, BLOB_PUBLIC_URL);
	let film;
	let state: FilmState = { watchlist: false, favorite: false, rating: null, watched: false };
	try {
		film = await getFilm(db, params.id.slice(0, 40), o);
		if (film && locals.user) {
			const uid = locals.user.id;
			const [[row], [seen]] = await Promise.all([
				db
					.select({
						watchlist: library.watchlist,
						favorite: library.favorite,
						rating: library.rating
					})
					.from(library)
					.where(and(eq(library.userId, uid), eq(library.filmId, film.id))),
				db
					.select({ id: watchEvents.id })
					.from(watchEvents)
					.where(and(eq(watchEvents.userId, uid), eq(watchEvents.filmId, film.id)))
					.limit(1)
			]);
			state = {
				watchlist: row?.watchlist ?? false,
				favorite: row?.favorite ?? false,
				rating: row?.rating ?? null,
				watched: !!seen
			};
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
