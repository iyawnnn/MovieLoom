import { errorLabel } from '#lib/server/security.ts';
import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.ts';
import { applyCache } from '#lib/seo.ts';
import { loadHub, searchHub } from '#lib/server/franchise/collections.ts';

/** Collections per step: full rows at every column count of the grid. */
const STEP = 24;

export const load: PageServerLoad = async ({ locals, setHeaders, url }) => {
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 80);
	const steps = Math.min(Math.max(Math.trunc(Number(url.searchParams.get('page'))) || 1, 1), 40);
	try {
		const hub = await loadHub(db, locals.user?.id);
		const list = q ? searchHub(hub, q) : hub.ranked;
		applyCache(setHeaders, locals);
		return {
			q,
			steps,
			universes: q ? [] : hub.universes,
			collections: list.slice(0, steps * STEP),
			total: list.length,
			failed: false
		};
	} catch (e) {
		console.error('franchises failed', errorLabel(e));
		applyCache(setHeaders, locals, true);
		return { q, steps, universes: [], collections: [], total: 0, failed: true };
	}
};
