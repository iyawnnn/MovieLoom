import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { callbackMessage } from '#lib/auth-form.ts';
import { enabledProviders } from '#lib/server/auth.ts';
import { safeRedirectPath } from '#lib/server/security.ts';

export const load: PageServerLoad = ({ locals, url }) => {
	const next = safeRedirectPath(url.searchParams.get('next'));
	if (locals.user) redirect(303, next);
	return {
		providers: enabledProviders,
		next,
		callbackError: callbackMessage(url.searchParams.get('error')),
		reset: url.searchParams.has('reset')
	};
};
