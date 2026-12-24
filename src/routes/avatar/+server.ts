import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { avatarVersion, fetchProfileImage } from '#lib/server/avatar.ts';

// The only URL ever fetched is the one stored on the signed-in user's own record. `v` is not a parameter of the fetch: it
// is a version tag that must match that record, which keeps each person's cached copy at a different address.
export const GET: RequestHandler = async ({ locals, fetch, url }) => {
	if (!locals.user?.image) error(404, 'No picture');
	if (url.searchParams.get('v') !== avatarVersion(locals.user.image)) error(404, 'No picture');
	const r = await fetchProfileImage(locals.user.image, { fetch });
	if (!r.ok) error(404, 'No picture');
	return new Response(r.bytes as BodyInit, {
		headers: {
			'content-type': r.type,
			// Private, and the address is versioned per picture: a shared browser never shows one person's picture to another.
			'cache-control': 'private, max-age=86400',
			'x-content-type-options': 'nosniff'
		}
	});
};
