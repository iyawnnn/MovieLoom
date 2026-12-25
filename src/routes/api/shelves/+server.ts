import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '#lib/server/db/index.ts';
import { getHomeShelvesPage, SHELF_PAGE_MAX } from '#lib/server/catalog/index.ts';
import { allow } from '#lib/server/ratelimit.ts';
import { errorLabel } from '#lib/server/security.ts';
import { cacheControl, catalogOptions } from '#lib/seo.ts';

/**
 * The next few home shelves, loaded as the visitor scrolls. Same data and the same visibility rules as the home page
 * (Mature films and their artwork only for a viewer who opted in), so a shared cache only ever holds the public version.
 */
export const GET: RequestHandler = async ({ url, cookies, locals, getClientAddress }) => {
	const from = Math.trunc(Number(url.searchParams.get('from')));
	if (!Number.isInteger(from) || from < 0 || from > 50) error(400, 'Invalid request');
	if (!allow(`shelves:${getClientAddress()}`, 20, 10_000)) error(429, 'Slow down');
	const o = catalogOptions(cookies);
	try {
		const page = await getHomeShelvesPage(db, o, from, from + SHELF_PAGE_MAX);
		return json(page, {
			headers: { 'cache-control': cacheControl({ private: !!locals.user || !!o.includeMature }) }
		});
	} catch (e) {
		console.error('shelves failed', errorLabel(e));
		error(503, 'Shelves are temporarily unavailable.');
	}
};
