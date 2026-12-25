import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '#lib/server/db/index.ts';
import { createConversation, listConversations } from '#lib/server/companion/conversations.ts';
import { assertSameOriginJson } from '../companion/handle';

const DOWN = 'Saved chats are not available right now.';

/** The signed-in person's chats, newest first. Anonymous visitors have none: their chat lives in their own tab. */
export const GET: RequestHandler = async ({ locals, url }) => {
	if (!locals.user) error(401, 'Sign in first.');
	const before = url.searchParams.get('before');
	const at = before ? new Date(before) : undefined;
	if (at && Number.isNaN(at.getTime())) error(400, 'Invalid request');
	try {
		return json(await listConversations(db, locals.user.id, { before: at }), {
			headers: { 'cache-control': 'private, no-store' }
		});
	} catch {
		error(503, DOWN);
	}
};

export const POST: RequestHandler = async ({ locals, request, url }) => {
	if (!locals.user) error(401, 'Sign in first.');
	assertSameOriginJson(request.headers, url.origin);
	try {
		return json(await createConversation(db, locals.user.id), {
			status: 201,
			headers: { 'cache-control': 'no-store' }
		});
	} catch {
		error(503, DOWN);
	}
};
