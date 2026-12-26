import type { LayoutServerLoad } from './$types';
import { enabledProviders } from '#lib/server/auth.ts';
import { avatarHref } from '#lib/server/avatar.ts';
import { tmdbEnabled } from '#lib/server/providers.ts';

export const load: LayoutServerLoad = ({ locals, cookies }) => ({
	// Only what the header needs: never the email, id or session.
	user: locals.user ? { name: locals.user.name, image: avatarHref(locals.user.image) } : null,
	providers: enabledProviders,
	mature: cookies.get('ml_mature') === '1',
	tmdb: tmdbEnabled()
});
