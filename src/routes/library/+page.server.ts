import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.ts';
import { getLibrary } from '#lib/server/library/index.ts';
import { loginHref } from '#lib/library-client.ts';

export const load: PageServerLoad = async ({ locals, url }) => {
	if (!locals.user) redirect(303, loginHref(url.pathname, url.search));
	return { library: await getLibrary(db, locals.user.id) };
};
