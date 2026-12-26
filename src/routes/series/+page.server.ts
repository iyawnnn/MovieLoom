import { errorLabel } from '#lib/server/security.ts';
import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.ts';
import { applyCache } from '#lib/seo.ts';
import { listSeries } from './queries.ts';

export const load: PageServerLoad = async ({ locals, setHeaders }) => {
	try {
		const list = await listSeries(db);
		applyCache(setHeaders, locals);
		return { series: list, failed: false };
	} catch (e) {
		console.error('series list failed', errorLabel(e));
		applyCache(setHeaders, locals, true);
		return { series: [], failed: true };
	}
};
