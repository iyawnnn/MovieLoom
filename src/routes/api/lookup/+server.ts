import { createHmac } from 'node:crypto';
import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '#lib/server/db/index.ts';
import { filmsByIds } from '#lib/server/catalog/index.ts';
import { createDbUsageStore } from '#lib/server/ai/store.ts';
import { createResolver, type LookupResult } from '#lib/server/ingest/ondemand.ts';
import { assertSameOriginJson } from '../companion/handle';
import { BETTER_AUTH_SECRET, UA_CONTACT } from '$app/env/private';
import type { FilmSummary } from '#lib/types.ts';

export type LookupReply =
	| { status: 'imported'; films: FilmSummary[] }
	| { status: 'miss' | 'error' }
	| { status: 'denied'; reason: Extract<LookupResult, { status: 'denied' }>['reason'] };

/**
 * "Look this film up": one bounded Wikidata import for a title the catalog lacks. The same caps as the companion
 * (site 60/day, user 10/day, visitor 4/day, a day-long memory of misses); nothing runs on typing.
 */
export const POST: RequestHandler = async ({ request, locals, url, getClientAddress, fetch }) => {
	assertSameOriginJson(request.headers, url.origin);
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		error(400, 'Invalid request');
	}
	const title = (body as { title?: unknown } | null)?.title;
	if (typeof title !== 'string' || title.trim().length < 2 || title.length > 100)
		error(400, 'Invalid request');
	const ipHash = createHmac('sha256', BETTER_AUTH_SECRET!)
		.update(getClientAddress() || 'unknown')
		.digest('hex')
		.slice(0, 32);
	const lookup = createResolver({
		db,
		store: createDbUsageStore(db),
		now: () => new Date(),
		net: {
			fetch,
			userAgent: `MovieLoom/2.0 (${UA_CONTACT ?? url.origin}) lookup`,
			sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
			now: () => Date.now()
		}
	});
	const r = await lookup(title, { userId: locals.user?.id, ipHash });
	const reply: LookupReply =
		r.status === 'imported' ? { status: 'imported', films: await filmsByIds(db, r.ids) } : r;
	return json(reply, { headers: { 'cache-control': 'no-store' } });
};
