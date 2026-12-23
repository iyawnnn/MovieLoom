import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { auth } from '#lib/server/auth.ts';
import { db } from '#lib/server/db/index.ts';
import { deleteAccount } from '#lib/server/library/index.ts';

/** Deletes the signed-in user's data and sessions. The body must confirm with the word DELETE. */
export const DELETE: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) error(401, 'Sign in first.');
	if (!request.headers.get('content-type')?.startsWith('application/json')) error(415, 'JSON only');
	const body = (await request.json().catch(() => null)) as { confirm?: unknown } | null;
	if (body?.confirm !== 'DELETE') error(400, 'Confirmation required');
	await deleteAccount(db, locals.user.id);
	await auth.api.signOut({ headers: request.headers }).catch(() => undefined);
	return json({ ok: true });
};
