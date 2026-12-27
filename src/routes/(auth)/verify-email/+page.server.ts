import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { enabledProviders } from '#lib/server/auth.ts';
import { safeRedirectPath } from '#lib/server/security.ts';

export const load: PageServerLoad = ({ url }) => {
	if (!enabledProviders.includes('email')) redirect(303, '/login');
	const q = url.searchParams;
	return {
		// Better Auth comes back here with ?error= when the link was wrong or too old.
		state: q.has('error') ? 'failed' : q.has('ok') ? 'done' : 'ask',
		next: safeRedirectPath(q.get('next'))
	} as const;
};
