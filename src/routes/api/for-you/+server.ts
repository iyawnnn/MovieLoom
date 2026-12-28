import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { SCOPES } from '#lib/media.ts';
import { db } from '#lib/server/db/index.ts';
import { FILM_ID } from '#lib/server/library/api.ts';
import { refreshForYou, SEEN_MAX } from '#lib/server/personal/recommend.ts';
import { allow } from '#lib/server/ratelimit.ts';
import { errorLabel } from '#lib/server/security.ts';
import { assertSameOriginJson } from '../companion/handle';

/** Another For You selection for the signed-in viewer. Reads only: nothing about their taste is written. */
export const POST: RequestHandler = async ({ locals, request, url }) => {
	if (!locals.user) error(401, 'Sign in for recommendations.');
	assertSameOriginJson(request.headers, url.origin);
	const body = (await request.json().catch(() => null)) as {
		seen?: unknown;
		scope?: unknown;
	} | null;
	const scope = SCOPES.find((s) => s.scope === body?.scope)?.scope;
	const seen = body?.seen;
	if (
		!scope ||
		!Array.isArray(seen) ||
		seen.length > SEEN_MAX ||
		!seen.every((x): x is string => typeof x === 'string' && FILM_ID.test(x))
	)
		error(400, 'Invalid request');
	if (!allow(`for-you:${locals.user.id}`, 10, 60_000)) error(429, 'Slow down');
	try {
		return json(await refreshForYou(db, locals.user.id, seen, scope), {
			headers: { 'cache-control': 'private, no-store' }
		});
	} catch (e) {
		console.error('for-you refresh failed', errorLabel(e));
		error(503, 'Recommendations are temporarily unavailable.');
	}
};
