import { createHmac } from 'node:crypto';
import type { LayoutServerLoad } from './$types';
import { enabledProviders } from '#lib/server/auth.ts';
import { avatarHref } from '#lib/server/avatar.ts';
import { tmdbEnabled } from '#lib/server/providers.ts';
import { BETTER_AUTH_SECRET } from '$app/env/private';

export const load: LayoutServerLoad = ({ locals }) => ({
	// Only what the header needs: never the email, id or session.
	user: locals.user ? { name: locals.user.name, image: avatarHref(locals.user.image) } : null,
	// A one-way tag of the account, so this tab can tell whose assistant chat it holds without ever seeing the id.
	chatOwner: locals.user
		? createHmac('sha256', BETTER_AUTH_SECRET ?? 'build')
				.update(`chat:${locals.user.id}`)
				.digest('hex')
				.slice(0, 16)
		: 'anon',
	providers: enabledProviders,
	tmdb: tmdbEnabled()
});
