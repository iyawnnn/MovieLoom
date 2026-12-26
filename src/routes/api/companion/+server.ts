import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '#lib/server/db/index.ts';
import { createDbUsageStore } from '#lib/server/ai/store.ts';
import { DEFAULT_LIMITS } from '#lib/server/ai/budget.ts';
import { BadRequest } from '#lib/server/library/api.ts';
import { createResolver } from '#lib/server/ingest/ondemand.ts';
import { visitorKey } from '#lib/server/ratelimit.ts';
import { UA_CONTACT } from '$app/env/private';
import {
	AI_DAILY_NEURON_BUDGET,
	AI_ENABLED,
	AI_IP_TURNS_PER_DAY,
	AI_USER_TURNS_PER_DAY,
	BETTER_AUTH_SECRET,
	CF_ACCOUNT_ID,
	CF_API_TOKEN
} from '$app/env/private';
import { interestFacets } from '#lib/server/personal/interests.ts';
import { recordInterests } from '#lib/server/personal/store.ts';
import { assertSameOriginJson, handleCompanion } from './handle';

/** Generous for a person, far below a script. Counts every ask, AI or not. */
const ASKS_PER_DAY = 300;

export const POST: RequestHandler = async ({ request, locals, url, getClientAddress, fetch }) => {
	assertSameOriginJson(request.headers, url.origin);
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		error(400, 'Invalid request');
	}
	// Conversations live in the visitor's tab (sessionStorage) and ride along with each request; nothing is stored here. An older
	// client's `conversationId` is ignored.
	if (
		typeof body === 'object' &&
		body !== null &&
		!Array.isArray(body) &&
		'conversationId' in body
	) {
		const { conversationId: _ignored, ...rest } = body as Record<string, unknown>;
		void _ignored;
		body = rest;
	}
	try {
		const store = createDbUsageStore(db);
		// Retrieval costs database time even when no AI turn is spent, so each visitor also gets a daily count of asks.
		const day = new Date().toISOString().slice(0, 10);
		const who = locals.user
			? `user:${locals.user.id}`
			: `ip:${visitorKey(getClientAddress(), BETTER_AUTH_SECRET!)}`;
		if ((await store.increment(`ask-${who}`, day, 1)) > ASKS_PER_DAY)
			error(429, 'Too many requests');
		const reply = await handleCompanion(
			{
				db,
				store,
				lookup: createResolver({
					db,
					store,
					now: () => new Date(),
					net: {
						fetch,
						userAgent: `MovieLoom/2.0 (${UA_CONTACT ?? url.origin}) companion`,
						sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
						now: () => Date.now()
					}
				}),
				limits: {
					...DEFAULT_LIMITS,
					enabled: AI_ENABLED,
					dailyNeuronBudget: AI_DAILY_NEURON_BUDGET,
					userTurnsPerDay: AI_USER_TURNS_PER_DAY,
					ipTurnsPerDay: AI_IP_TURNS_PER_DAY
				},
				accountId: CF_ACCOUNT_ID,
				token: CF_API_TOKEN,
				ipSecret: BETTER_AUTH_SECRET!, // required at start; only undefined while building
				fetch
			},
			{
				body,
				ip: getClientAddress(),
				userId: locals.user?.id
			}
		);
		// What a signed-in viewer asked for (theme names only, never their words) tunes their For You row; failure is ignored.
		if (locals.user) {
			const facets = interestFacets(reply.intent);
			if (facets.length) await recordInterests(db, locals.user.id, facets).catch(() => {});
		}
		const out = reply;
		return json(out, { headers: { 'cache-control': 'no-store' } });
	} catch (e) {
		if (e instanceof BadRequest) error(400, 'Invalid request');
		throw e;
	}
};
