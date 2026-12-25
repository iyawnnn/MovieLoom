import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '#lib/server/db/index.ts';
import { getTrailer } from '#lib/server/catalog/index.ts';
import { allow } from '#lib/server/ratelimit.ts';
import { errorLabel } from '#lib/server/security.ts';
import { cacheControl, catalogOptions } from '#lib/seo.ts';

const FILM_ID = /^[A-Za-z0-9_-]{1,40}$/;

/** The official or filmmaker trailer id, fetched only when the viewer presses "Watch trailer". Cacheable for everyone except viewers who opted in to Mature films. */
export const GET: RequestHandler = async ({ params, cookies, getClientAddress }) => {
	if (!FILM_ID.test(params.id)) error(404, 'No trailer');
	if (!allow(`trailer:${getClientAddress()}`, 30, 10_000)) error(429, 'Slow down');
	const o = catalogOptions(cookies);
	try {
		const trailer = await getTrailer(db, params.id, o);
		if (!trailer) error(404, 'No trailer');
		// A trailer an opted-in viewer was allowed to see (a Mature film) must never reach a shared cache.
		return json(trailer, {
			headers: { 'cache-control': cacheControl({ private: !!o.includeMature, long: true }) }
		});
	} catch (e) {
		if (e && typeof e === 'object' && 'status' in e) throw e;
		console.error('trailer failed', errorLabel(e));
		error(503, 'Trailers are temporarily unavailable.');
	}
};
