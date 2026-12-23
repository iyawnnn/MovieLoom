import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '#lib/server/db/index.ts';
import { createDbUsageStore } from '#lib/server/ai/store.ts';
import { DEFAULT_LIMITS } from '#lib/server/ai/budget.ts';
import { BadRequest } from '#lib/server/library/api.ts';
import {
	AI_DAILY_NEURON_BUDGET,
	AI_ENABLED,
	AI_IP_TURNS_PER_DAY,
	AI_USER_TURNS_PER_DAY,
	BETTER_AUTH_SECRET,
	BLOB_PUBLIC_URL,
	CF_ACCOUNT_ID,
	CF_API_TOKEN
} from '$app/env/private';
import { assertSameOriginJson, handleCompanion } from './handle';

export const POST: RequestHandler = async ({ request, locals, url, getClientAddress, fetch }) => {
	assertSameOriginJson(request.headers, url.origin);
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		error(400, 'Invalid request');
	}
	try {
		const reply = await handleCompanion(
			{
				db,
				store: createDbUsageStore(db),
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
				fetch,
				imageBase: BLOB_PUBLIC_URL
			},
			{ body, ip: getClientAddress(), userId: locals.user?.id }
		);
		return json(reply, { headers: { 'cache-control': 'no-store' } });
	} catch (e) {
		if (e instanceof BadRequest) error(400, 'Invalid request');
		throw e;
	}
};
