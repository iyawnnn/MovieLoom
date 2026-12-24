import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '#lib/server/db/index.ts';
import { createDbUsageStore } from '#lib/server/ai/store.ts';
import { DEFAULT_LIMITS } from '#lib/server/ai/budget.ts';
import { BadRequest } from '#lib/server/library/api.ts';
import { createResolver } from '#lib/server/ingest/ondemand.ts';
import { catalogOptions } from '#lib/seo.ts';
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
import { assertSameOriginJson, handleCompanion } from './handle';

export const POST: RequestHandler = async ({
	request,
	locals,
	url,
	getClientAddress,
	fetch,
	cookies
}) => {
	assertSameOriginJson(request.headers, url.origin);
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		error(400, 'Invalid request');
	}
	try {
		const store = createDbUsageStore(db);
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
				userId: locals.user?.id,
				...catalogOptions(cookies)
			}
		);
		return json(reply, { headers: { 'cache-control': 'no-store' } });
	} catch (e) {
		if (e instanceof BadRequest) error(400, 'Invalid request');
		throw e;
	}
};
