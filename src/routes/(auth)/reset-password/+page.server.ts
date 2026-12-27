import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { enabledProviders } from '#lib/server/auth.ts';

export const load: PageServerLoad = ({ url }) => {
	if (!enabledProviders.includes('email')) redirect(303, '/login');
	return { token: url.searchParams.get('token') };
};
