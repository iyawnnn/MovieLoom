import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { fetchProfileImage } from '#lib/server/avatar.ts';

// Takes no parameter: the only URL ever fetched is the one stored on the signed-in user's own record.
export const GET: RequestHandler = async ({ locals, fetch }) => {
	if (!locals.user?.image) error(404, 'No picture');
	const r = await fetchProfileImage(locals.user.image, { fetch });
	if (!r.ok) error(404, 'No picture');
	return new Response(r.bytes as BodyInit, {
		headers: {
			'content-type': r.type,
			// Private: the picture belongs to one person and must never sit in a shared cache.
			'cache-control': 'private, max-age=86400',
			'x-content-type-options': 'nosniff'
		}
	});
};
