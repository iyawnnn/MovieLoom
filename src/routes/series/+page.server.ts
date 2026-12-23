import { errorLabel } from '#lib/server/security.ts';
import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.ts';
import { applyCache, catalogOptions } from '#lib/seo.ts';
import { listSeries } from './queries.ts';

export const load: PageServerLoad = async ({ cookies, locals, setHeaders }) => {
	const o = catalogOptions(cookies, undefined);
	try {
		const list = await listSeries(db, o);
		applyCache(setHeaders, locals, o);
		return { series: list, failed: false };
	} catch (e) {
		console.error('series list failed', errorLabel(e));
		applyCache(setHeaders, locals, o, true);
		return { series: [], failed: true };
	}
};
