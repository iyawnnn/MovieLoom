import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '#lib/server/db/index.ts';
import { filmLibraryState, getQuickView } from '#lib/server/catalog/index.ts';
import { allow } from '#lib/server/ratelimit.ts';
import { errorLabel } from '#lib/server/security.ts';
import { cacheControl, catalogOptions } from '#lib/seo.ts';

const FILM_ID = /^[A-Za-z0-9_-]{1,40}$/;

/** Quick view data for one film. The viewer's library state rides along only for a signed-in viewer, and then nothing is cached. */
export const GET: RequestHandler = async ({ params, cookies, locals, getClientAddress }) => {
	if (!FILM_ID.test(params.id)) error(404, 'Film not found');
	if (!allow(`quick:${getClientAddress()}`, 60, 10_000)) error(429, 'Slow down');
	const o = catalogOptions(cookies);
	try {
		const film = await getQuickView(db, params.id, o);
		if (!film) error(404, 'Film not found');
		const state = locals.user ? await filmLibraryState(db, locals.user.id, film.id) : null;
		return json(
			{ film, state, signedIn: !!locals.user },
			{
				headers: { 'cache-control': cacheControl({ private: !!locals.user || !!o.includeMature }) }
			}
		);
	} catch (e) {
		if (e && typeof e === 'object' && 'status' in e) throw e;
		console.error('quick view failed', errorLabel(e));
		error(503, 'The catalog is temporarily unavailable.');
	}
};
