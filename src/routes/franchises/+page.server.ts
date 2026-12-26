import { errorLabel } from '#lib/server/security.ts';
import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.ts';
import { applyCache } from '#lib/seo.ts';
import { listFranchises } from '#lib/server/franchise/queries.ts';

export const load: PageServerLoad = async ({ locals, setHeaders }) => {
	try {
		const list = await listFranchises(db);
		applyCache(setHeaders, locals);
		return { franchises: list, failed: false };
	} catch (e) {
		console.error('franchises failed', errorLabel(e));
		applyCache(setHeaders, locals, true);
		return { franchises: [], failed: true };
	}
};
