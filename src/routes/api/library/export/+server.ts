import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '#lib/server/db/index.ts';
import { exportUser } from '#lib/server/library/index.ts';

export const GET: RequestHandler = async ({ locals }) => {
	if (!locals.user) error(401, 'Sign in to export your library.');
	const data = await exportUser(db, locals.user.id);
	return json(data, {
		headers: {
			'content-disposition': 'attachment; filename="movieloom-library.json"',
			'cache-control': 'no-store'
		}
	});
};
