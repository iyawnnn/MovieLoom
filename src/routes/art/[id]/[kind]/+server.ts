import type { RequestHandler } from './$types';
import { ART_ENABLED } from '$app/env/private';
import { db } from '#lib/server/db/index.ts';
import { createDbUsageStore } from '#lib/server/ai/store.ts';
import { createArtLookup } from '#lib/server/art/lookup.ts';
import { createArtServer } from '#lib/server/art/serve.ts';

// One instance per server process, so the in-flight and per-address guards persist between requests.
const serve = createArtServer({
	enabled: ART_ENABLED,
	store: createDbUsageStore(db),
	fetch: (input, init) => fetch(input, init),
	lookup: createArtLookup(db)
});

// Artwork for the pages. The browser never loads a provider URL: this route fetches on a CDN miss and the CDN keeps the bytes.
export const GET: RequestHandler = ({ params, url, getClientAddress }) =>
	serve({ id: params.id, kind: params.kind, hasQuery: url.search !== '', ip: getClientAddress() });
