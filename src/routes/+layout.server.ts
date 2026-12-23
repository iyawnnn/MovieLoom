import type { LayoutServerLoad } from './$types';
import { enabledProviders } from '#lib/server/auth.ts';

export const load: LayoutServerLoad = ({ locals, cookies }) => ({
	// Only what the header needs: never the email, id or session.
	user: locals.user ? { name: locals.user.name, image: locals.user.image ?? null } : null,
	providers: enabledProviders,
	mature: cookies.get('ml_mature') === '1'
});
