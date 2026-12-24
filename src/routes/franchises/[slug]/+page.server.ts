import { errorLabel } from '#lib/server/security.ts';
import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.ts';
import { applyCache, catalogOptions } from '#lib/seo.ts';
import { getFranchise } from '#lib/server/franchise/queries.ts';

export const load: PageServerLoad = async ({ params, cookies, locals, setHeaders }) => {
	const o = catalogOptions(cookies);
	let franchise;
	try {
		franchise = await getFranchise(db, params.slug.slice(0, 80), o, locals.user?.id);
	} catch (e) {
		console.error('franchise failed', errorLabel(e));
		error(503, 'Franchise data is temporarily unavailable.');
	}
	if (!franchise) error(404, 'Franchise not found');
	applyCache(setHeaders, locals, o);
	return { franchise };
};
