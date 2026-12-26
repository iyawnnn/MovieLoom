import { errorLabel } from '#lib/server/security.ts';
import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.ts';
import { applyCache } from '#lib/seo.ts';
import { getSeries } from '../queries.ts';

export const load: PageServerLoad = async ({ params, locals, setHeaders }) => {
	let s;
	try {
		s = await getSeries(db, params.id.slice(0, 80));
	} catch (e) {
		console.error('series failed', errorLabel(e));
		error(503, 'The catalog is temporarily unavailable.');
	}
	if (!s || s.members.length === 0) error(404, 'Series not found');
	applyCache(setHeaders, locals);
	return { series: s };
};
