import { errorLabel } from '#lib/server/security.ts';
import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.ts';
import { searchFilms } from '#lib/server/catalog/index.ts';
import { applyCache, catalogOptions } from '#lib/seo.ts';
import { listSeries } from '../series/queries.ts';

export const load: PageServerLoad = async ({ url, cookies, locals, setHeaders }) => {
	const o = catalogOptions(cookies);
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
	let films: Awaited<ReturnType<typeof searchFilms>> = [];
	let series: Awaited<ReturnType<typeof listSeries>> = [];
	let failed = false;
	if (q.length >= 2) {
		try {
			[films, series] = await Promise.all([
				searchFilms(db, q, { ...o, limit: 48 }),
				listSeries(db, o).then((list) =>
					list.filter((item) => item.name.toLowerCase().includes(q.toLowerCase()))
				)
			]);
		} catch (e) {
			failed = true;
			console.error('search failed', errorLabel(e));
		}
	}
	applyCache(setHeaders, locals, o, failed);
	return { q, films, series, failed };
};
