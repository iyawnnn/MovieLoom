import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { enabledProviders } from '#lib/server/auth.ts';
import { safeRedirectPath } from '#lib/server/security.ts';

/** The address a confirmation link is for, only to show it: Better Auth checks the token itself. */
function emailOf(token: string | null): string | null {
	try {
		const part = JSON.parse(Buffer.from(token?.split('.')[1] ?? '', 'base64url').toString()) as {
			email?: unknown;
		};
		return typeof part.email === 'string' ? part.email : null;
	} catch {
		return null;
	}
}

export const load: PageServerLoad = ({ url }) => {
	if (!enabledProviders.includes('email')) redirect(303, '/login');
	const token = url.searchParams.get('token');
	return { token, email: emailOf(token), next: safeRedirectPath(url.searchParams.get('next')) };
};
