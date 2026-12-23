import { sequence, type Handle, type HandleServerError } from '@sveltejs/kit/hooks';
import { building } from '$app/env';
import { auth } from '#lib/server/auth.ts';
import { errorLabel, setSecurityHeaders } from '#lib/server/security.ts';
import { svelteKitHandler } from 'better-auth/svelte-kit';

const handleBetterAuth: Handle = async ({ event, resolve }) => {
	const session = await auth.api.getSession({ headers: event.request.headers });

	if (session) {
		event.locals.session = session.session;
		event.locals.user = session.user;
	}

	return svelteKitHandler({ event, resolve, auth, building });
};

// Outermost, so every response carries the headers: pages, endpoints, redirects and the auth handler's own.
// CSP is added by SvelteKit itself (kit.csp in vite.config.ts) because it needs the per-request nonce.
const handleSecurityHeaders: Handle = async ({ event, resolve }) => {
	const response = await resolve(event);
	setSecurityHeaders(response.headers, event.url.protocol === 'https:');
	return response;
};

export const handle: Handle = sequence(handleSecurityHeaders, handleBetterAuth);

// Unhandled errors are logged by label only: DB error messages carry the SQL and visitors' input.
export const handleError: HandleServerError = ({ error, event }) => {
	console.error(`${event.request.method} ${event.url.pathname}`, errorLabel(error));
	return { message: 'Something went wrong' };
};
