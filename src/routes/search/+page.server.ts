import { errorLabel } from '#lib/server/security.ts';
import type { PageServerLoad } from './$types';
import { BLOB_PUBLIC_URL } from '$app/env/private';
import { db } from '#lib/server/db/index.ts';
import { searchFilms } from '#lib/server/catalog/index.ts';
import { applyCache, catalogOptions } from '#lib/seo.ts';

export const load: PageServerLoad = async ({ url, cookies, locals, setHeaders }) => {
	const o = catalogOptions(cookies, BLOB_PUBLIC_URL);
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
	let films: Awaited<ReturnType<typeof searchFilms>> = [];
	let failed = false;
	if (q.length >= 2) {
		try {
			films = await searchFilms(db, q, { ...o, limit: 48 });
		} catch (e) {
			failed = true;
			console.error('search failed', errorLabel(e));
		}
	}
	applyCache(setHeaders, locals, o, failed);
	return { q, films, failed };
};
