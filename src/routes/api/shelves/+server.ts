import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { SCOPES } from '#lib/media.ts';
import { db } from '#lib/server/db/index.ts';
import { getHomeRows, SHELF_PAGE_MAX } from '#lib/server/catalog/index.ts';
import { CATEGORIES } from '#lib/server/discover/categories.ts';
import { allow } from '#lib/server/ratelimit.ts';
import { errorLabel } from '#lib/server/security.ts';
import { cacheControl } from '#lib/seo.ts';

/**
 * The next few home rows, loaded as the visitor scrolls. `order` is the row ids the page itself chose (so a personal or rotating
 * order carries over); ids that are not discovery categories are dropped, so the request can only name public rows.
 */
export const GET: RequestHandler = async ({ url, locals, getClientAddress }) => {
	const from = Math.trunc(Number(url.searchParams.get('from')));
	if (!Number.isInteger(from) || from < 0 || from > 50) error(400, 'Invalid request');
	const known = new Set(CATEGORIES.map((c) => c.id));
	const order = (url.searchParams.get('order') ?? '')
		.split(',')
		.slice(0, 20)
		.filter((id) => known.has(id));
	const scope = SCOPES.find((s) => s.scope === url.searchParams.get('scope'))?.scope;
	if (!order.length || !scope) error(400, 'Invalid request');
	if (!allow(`shelves:${getClientAddress()}`, 20, 10_000)) error(429, 'Slow down');
	try {
		const page = await getHomeRows(
			db,
			{ hideWatchedBy: locals.user?.id, kind: scope },
			order,
			from,
			from + SHELF_PAGE_MAX
		);
		return json(page, {
			headers: { 'cache-control': cacheControl({ private: !!locals.user }) }
		});
	} catch (e) {
		console.error('shelves failed', errorLabel(e));
		error(503, 'Shelves are temporarily unavailable.');
	}
};
