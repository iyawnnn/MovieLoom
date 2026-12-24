import { createHmac } from 'node:crypto';
import type { RequestHandler } from './$types';
import { ART_ENABLED, BETTER_AUTH_SECRET } from '$app/env/private';
import { db } from '#lib/server/db/index.ts';
import { createDbUsageStore } from '#lib/server/ai/store.ts';
import { clientNet } from '#lib/server/art/client.ts';
import { createArtLookup } from '#lib/server/art/lookup.ts';
import { createArtServer } from '#lib/server/art/serve.ts';

// One instance per server process, so the in-flight and per-address guards persist between requests.
const serve = createArtServer({
	enabled: ART_ENABLED,
	store: createDbUsageStore(db),
	fetch: (input, init) => fetch(input, init),
	lookup: createArtLookup(db)
});

// Raw addresses are never stored or used as a key: a keyed hash of the client's network (an IPv6 /64) stands in for it.
const clientKey = (ip: string) =>
	createHmac('sha256', BETTER_AUTH_SECRET!) // required at start; only undefined while building
		.update(clientNet(ip))
		.digest('hex')
		.slice(0, 32);

// Artwork for the pages. The browser never loads a provider URL: this route fetches on a CDN miss and the CDN keeps the bytes.
export const GET: RequestHandler = ({ params, url, getClientAddress }) =>
	serve({
		id: params.id,
		kind: params.kind,
		pathname: url.pathname,
		hasQuery: url.search !== '',
		ip: clientKey(getClientAddress())
	});
