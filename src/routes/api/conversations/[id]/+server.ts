import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '#lib/server/db/index.ts';
import {
	deleteConversation,
	getConversation,
	NotFound,
	renameConversation
} from '#lib/server/companion/conversations.ts';
import { catalogOptions } from '#lib/seo.ts';
import { assertSameOriginJson } from '../../companion/handle';

/** Not found and not yours answer the same way, so an id says nothing about other accounts. */
function fail(e: unknown): never {
	if (e instanceof NotFound) error(404, 'Not found');
	error(503, 'Saved chats are not available right now.');
}

export const GET: RequestHandler = async ({ locals, params, url, cookies }) => {
	if (!locals.user) error(401, 'Sign in first.');
	const before = Number(url.searchParams.get('before'));
	try {
		const c = await getConversation(db, locals.user.id, params.id, {
			...catalogOptions(cookies),
			before: Number.isInteger(before) && before > 0 ? before : undefined
		});
		return json(c, { headers: { 'cache-control': 'private, no-store' } });
	} catch (e) {
		fail(e);
	}
};

export const PATCH: RequestHandler = async ({ locals, params, request, url }) => {
	if (!locals.user) error(401, 'Sign in first.');
	assertSameOriginJson(request.headers, url.origin);
	const body = (await request.json().catch(() => null)) as { title?: unknown } | null;
	if (typeof body?.title !== 'string' || !body.title.trim() || body.title.length > 200)
		error(400, 'Invalid request');
	try {
		return json({ title: await renameConversation(db, locals.user.id, params.id, body.title) });
	} catch (e) {
		fail(e);
	}
};

export const DELETE: RequestHandler = async ({ locals, params, request, url }) => {
	if (!locals.user) error(401, 'Sign in first.');
	assertSameOriginJson(request.headers, url.origin);
	try {
		await deleteConversation(db, locals.user.id, params.id);
		return json({ ok: true });
	} catch (e) {
		fail(e);
	}
};
