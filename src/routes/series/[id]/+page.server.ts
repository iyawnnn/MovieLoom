import { errorLabel } from '#lib/server/security.ts';
import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { BLOB_PUBLIC_URL } from '$app/env/private';
import { db } from '#lib/server/db/index.ts';
import { applyCache, catalogOptions } from '#lib/seo.ts';
import { getSeries } from '../queries.ts';

export const load: PageServerLoad = async ({ params, cookies, locals, setHeaders }) => {
	const o = catalogOptions(cookies, BLOB_PUBLIC_URL);
	let s;
	try {
		s = await getSeries(db, params.id.slice(0, 80), o);
	} catch (e) {
		console.error('series failed', errorLabel(e));
		error(503, 'The catalog is temporarily unavailable.');
	}
	if (!s || s.members.length === 0) error(404, 'Series not found');
	applyCache(setHeaders, locals, o);
	return { series: s };
};
