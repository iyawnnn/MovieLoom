// A title's page: the same for a film (/film/[id]) and a show (/tv/[id]). The other kind's address moves to the right one.
import { errorLabel } from '#lib/server/security.ts';
import { titleHref } from '#lib/media.ts';
import type { MediaKind } from '#lib/types.ts';
import { error, redirect, type RequestEvent } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { filmLibraryState, getFilm } from '#lib/server/catalog/index.ts';
import { filmCollection, type FilmCollection } from '#lib/server/franchise/for-film.ts';
import { applyCache } from '#lib/seo.ts';
import type { FilmState } from '#lib/library-client.ts';

export async function loadTitle(
	kind: MediaKind,
	id: string,
	{ locals, setHeaders }: Pick<RequestEvent, 'locals' | 'setHeaders'>
) {
	let film;
	let collection: FilmCollection | null = null;
	let state: FilmState = { watchlist: false, favorite: false, rating: null, watched: false };
	try {
		film = await getFilm(db, id.slice(0, 40), { hideWatchedBy: locals.user?.id });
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
	if (!film) error(404, kind === 'show' ? 'TV show not found' : 'Film not found');
	if (film.kind !== kind) redirect(308, titleHref(film));
	applyCache(setHeaders, locals);
	return { film, collection, state, signedIn: !!locals.user };
}
