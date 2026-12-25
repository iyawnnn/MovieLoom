import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '#lib/server/db/index.ts';
import { createDbUsageStore } from '#lib/server/ai/store.ts';
import { DEFAULT_LIMITS } from '#lib/server/ai/budget.ts';
import { BadRequest } from '#lib/server/library/api.ts';
import { createResolver } from '#lib/server/ingest/ondemand.ts';
import { catalogOptions } from '#lib/seo.ts';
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
import {
	appendTurn,
	createConversation,
	Full,
	isConversationId,
	loadTurnContext,
	NotFound,
	type ConversationState
} from '#lib/server/companion/conversations.ts';
import { sanitizeFilter } from '#lib/server/reco/parse.ts';
import { assertSameOriginJson, handleCompanion } from './handle';
import type { CompanionReply } from './types';

/** Generous for a person, far below a script. Counts every ask, AI or not. */
const ASKS_PER_DAY = 300;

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
	// A signed-in person can ask inside a saved chat ("new" opens one). The chat, not the client, supplies the history, the
	// shown films and the intent, so another account's id cannot be used to read or steer anything.
	let saved: {
		id: string | null;
		context: (ConversationState & { history: unknown[] }) | null;
	} | null = null;
	let conversationId: unknown;
	if (
		typeof body === 'object' &&
		body !== null &&
		!Array.isArray(body) &&
		'conversationId' in body
	) {
		const { conversationId: cid, ...rest } = body as Record<string, unknown>;
		conversationId = cid;
		body = rest;
	}
	if (conversationId !== undefined) {
		if (!locals.user) error(401, 'Sign in first.');
		try {
			if (conversationId === 'new') {
				saved = { id: null, context: null }; // created once there is an answer to keep
			} else if (isConversationId(conversationId)) {
				saved = {
					id: conversationId,
					context: await loadTurnContext(db, locals.user.id, conversationId)
				};
			} else error(400, 'Invalid request');
		} catch (e) {
			if (e instanceof NotFound) error(404, 'Not found');
			if (e instanceof Full) error(409, 'This chat is full. Start a new one.');
			if (e && typeof e === 'object' && 'status' in e) throw e;
			// Saved chats are down (not migrated, database busy): the question is still answered, just not kept.
			saved = null;
		}
		if (saved) {
			const text = (body as { message?: unknown } | null)?.message;
			body = {
				message: text,
				history: saved.context?.history ?? [],
				shown: saved.context?.shown ?? [],
				intent: saved.context?.intent ?? {}
			};
		}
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
				userId: locals.user?.id,
				...catalogOptions(cookies)
			}
		);
		const question = (body as { message?: string }).message ?? '';
		let conversation: { id: string; title: string } | null = null;
		if (saved && locals.user) {
			try {
				const cid = saved.id ?? (await createConversation(db, locals.user.id)).id;
				const t = await appendTurn(db, locals.user.id, cid, {
					question,
					reply: reply.reply,
					picks: reply.picks.map((p) => ({ id: p.film.id, reason: p.reason })),
					meta: {
						mode: reply.mode,
						why: reply.why,
						hasMore: reply.hasMore,
						hiddenMature: reply.hiddenMature,
						notFound: reply.notFound
					},
					intent: sanitizeFilter(reply.intent),
					shown: [...(saved.context?.shown ?? []), ...reply.picks.map((p) => p.film.id)]
				});
				conversation = t;
			} catch {
				// The answer stands even if it could not be saved; the page shows it as not saved.
			}
		}
		const out: CompanionReply & { conversation?: { id: string; title: string } | null } = {
			...reply,
			...(conversationId !== undefined ? { conversation } : {})
		};
		return json(out, { headers: { 'cache-control': 'no-store' } });
	} catch (e) {
		if (e instanceof BadRequest) error(400, 'Invalid request');
		throw e;
	}
};
