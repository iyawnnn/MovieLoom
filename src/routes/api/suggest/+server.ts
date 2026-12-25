import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '#lib/server/db/index.ts';
import { suggest } from '#lib/server/catalog/index.ts';
import { allow } from '#lib/server/ratelimit.ts';
import { errorLabel } from '#lib/server/security.ts';

/** Title, franchise, person and series suggestions. No provider calls (a thumbnail is just a /art URL the browser may load); edge-cacheable, nothing here is personal. */
export const GET: RequestHandler = async ({ url, getClientAddress }) => {
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
	if (q.length < 2) return json([], { headers: { 'cache-control': 'public, max-age=300' } });
	if (!allow(`suggest:${getClientAddress()}`, 40, 10_000)) error(429, 'Slow down');
	try {
		return json(await suggest(db, q), {
			headers: { 'cache-control': 'public, max-age=30, s-maxage=120, stale-while-revalidate=600' }
		});
	} catch (e) {
		console.error('suggest failed', errorLabel(e));
		return json([], { status: 503, headers: { 'cache-control': 'no-store' } });
	}
};
