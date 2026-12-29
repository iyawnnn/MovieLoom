import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '#lib/server/db/index.ts';
import { assertSameOriginJson } from '../companion/handle';
import { libraryStates } from '#lib/server/library/index.ts';
import { BadRequest, parseLibraryAction, runLibraryAction } from '#lib/server/library/api.ts';

/** What the viewer has done with each title, for the buttons on cards. */
export const GET: RequestHandler = async ({ locals, setHeaders }) => {
	if (!locals.user) error(401, 'Sign in to keep a library.');
	setHeaders({ 'cache-control': 'private, no-store' });
	return json({ states: await libraryStates(db, locals.user.id) });
};

export const POST: RequestHandler = async ({ locals, request, url }) => {
	if (!locals.user) error(401, 'Sign in to keep a library.');
	// SvelteKit's CSRF check only covers form content types, so JSON posts check Origin and declare their type.
	assertSameOriginJson(request.headers, url.origin);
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
		if (e instanceof Error && e.message === 'not a show')
			error(400, 'Only a TV show can be in progress');
		if (e instanceof Error && e.message === 'watch log full') error(409, 'Your watch log is full');
		throw e;
	}
};
