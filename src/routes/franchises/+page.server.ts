import { errorLabel } from '#lib/server/security.ts';
import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.ts';
import { applyCache, catalogOptions } from '#lib/seo.ts';
import { listFranchises } from '#lib/server/franchise/queries.ts';

export const load: PageServerLoad = async ({ cookies, locals, setHeaders }) => {
	const o = catalogOptions(cookies);
	try {
		const list = await listFranchises(db);
		applyCache(setHeaders, locals, o);
		return { franchises: list, failed: false };
	} catch (e) {
		console.error('franchises failed', errorLabel(e));
		applyCache(setHeaders, locals, o, true);
		return { franchises: [], failed: true };
	}
};
