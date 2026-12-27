import { sequence, type Handle, type HandleServerError } from '@sveltejs/kit/hooks';
import { building } from '$app/env';
import { TMDB_ENABLED } from '$app/env/private';
import { configureProviders } from '#lib/server/providers.ts';
import { auth } from '#lib/server/auth.ts';
import { errorLabel, setSecurityHeaders } from '#lib/server/security.ts';
import { svelteKitHandler } from 'better-auth/svelte-kit';

configureProviders({ tmdb: TMDB_ENABLED });

const handleBetterAuth: Handle = async ({ event, resolve }) => {
	const session = await auth.api.getSession({ headers: event.request.headers });

	if (session) {
		event.locals.session = session.session;
		event.locals.user = session.user;
	}

	const response = await svelteKitHandler({ event, resolve, auth, building });
	// The same URL differs by account: without this a shared cache would hand a signed-in viewer the stored guest page.
	response.headers.append('Vary', 'Cookie');
	return response;
};

// Outermost, so every response carries the headers: pages, endpoints, redirects and the auth handler's own.
// CSP is added by SvelteKit itself (kit.csp in vite.config.ts) because it needs the per-request nonce.
const handleSecurityHeaders: Handle = async ({ event, resolve }) => {
	const response = await resolve(event);
	setSecurityHeaders(response.headers, event.url.protocol === 'https:');
	return response;
};

// /art serves public, CDN-cached bytes: no session lookup (a DB read per image) and nothing that could set a cookie.
const skipAuthForArt =
	(next: Handle): Handle =>
	({ event, resolve }) =>
		event.url.pathname.startsWith('/art/') ? resolve(event) : next({ event, resolve });

export const handle: Handle = sequence(handleSecurityHeaders, skipAuthForArt(handleBetterAuth));

// Unhandled errors are logged by label only: DB error messages carry the SQL and visitors' input.
export const handleError: HandleServerError = ({ error, event }) => {
	console.error(`${event.request.method} ${event.url.pathname}`, errorLabel(error));
	return { message: 'Something went wrong' };
};
