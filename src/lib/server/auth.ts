import {
	ORIGIN,
	BETTER_AUTH_SECRET,
	GOOGLE_CLIENT_ID,
	GOOGLE_CLIENT_SECRET
} from '$app/env/private';
import { betterAuth } from 'better-auth/minimal';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { sveltekitCookies } from 'better-auth/svelte-kit';
import { getRequestEvent } from '$app/server';
import { db } from '#lib/server/db/index.ts';

// Google is switched on only when both its id and secret are set, so a missing OAuth client means "no button",
// never a half-configured sign-in.
const social =
	GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET
		? { google: { clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET } }
		: {};

/** Names of the providers that are actually configured (for the sign-in page). */
export const enabledProviders = Object.keys(social) as Array<'google'>;

export const auth = betterAuth({
	baseURL: ORIGIN,
	secret: BETTER_AUTH_SECRET,
	onAPIError: { errorURL: '/login' },
	database: drizzleAdapter(db, { provider: 'pg' }),
	// OAuth only (SPEC D1): no passwords to store, leak or reset.
	emailAndPassword: { enabled: false },
	socialProviders: social,
	// No trustedProviders: implicit linking by email needs the provider to report the email as verified.
	account: { accountLinking: { enabled: true } },
	session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24 },
	plugins: [
		sveltekitCookies(getRequestEvent) // make sure this is the last plugin in the array
	]
});
