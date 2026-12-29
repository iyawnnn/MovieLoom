import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '#lib/server/db/index.ts';
import { filmsByIds } from '#lib/server/catalog/index.ts';
import { visitorKey } from '#lib/server/ratelimit.ts';
import { createDbUsageStore } from '#lib/server/ai/store.ts';
import { createResolver } from '#lib/server/ingest/ondemand.ts';
import { assertSameOriginJson } from '../companion/handle';
import { BETTER_AUTH_SECRET, UA_CONTACT } from '$app/env/private';
import type { LookupReply } from '#lib/types.ts';

/**
 * "Look it up" on an empty search: one bounded Wikidata import for a title the catalog lacks. It shares Ask's caps and its
 * day-long memory of misses (ingest/ondemand.ts); nothing runs on typing.
 */
export const POST: RequestHandler = async ({ request, locals, url, getClientAddress, fetch }) => {
	assertSameOriginJson(request.headers, url.origin);
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		error(400, 'Invalid request');
	}
	const { title, id, ...extra } = (body ?? {}) as { title?: unknown; id?: unknown };
	if (
		typeof title !== 'string' ||
		title.trim().length < 2 ||
		title.length > 100 ||
		(id !== undefined && (typeof id !== 'string' || !/^Q\d+$/.test(id))) ||
		Object.keys(extra).length
	)
		error(400, 'Invalid request');
	const ipHash = visitorKey(getClientAddress(), BETTER_AUTH_SECRET!);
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
	const r = await lookup(title, { userId: locals.user?.id, ipHash }, id);
	const reply: LookupReply =
		r.status === 'imported' ? { status: 'imported', films: await filmsByIds(db, r.ids) } : r;
	return json(reply, { headers: { 'cache-control': 'no-store' } });
};
