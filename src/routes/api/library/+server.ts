import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '#lib/server/db/index.ts';
import { BadRequest, parseLibraryAction, runLibraryAction } from '#lib/server/library/api.ts';

export const POST: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) error(401, 'Sign in to keep a library.');
	// SvelteKit's CSRF check only covers form content types, so JSON posts must declare themselves.
	if (!request.headers.get('content-type')?.startsWith('application/json')) error(415, 'JSON only');
	let action;
	try {
		action = parseLibraryAction(await request.json());
	} catch (e) {
		if (e instanceof BadRequest || e instanceof SyntaxError) error(400, 'Invalid request');
		throw e;
	}
	try {
		return json(await runLibraryAction(db, locals.user.id, action));
	} catch (e) {
		if (e instanceof Error && e.message === 'unknown film') error(404, 'Unknown film');
		throw e;
	}
};
