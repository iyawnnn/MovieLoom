import {
	ORIGIN,
	BETTER_AUTH_SECRET,
	EMAIL_FROM,
	GOOGLE_CLIENT_ID,
	GOOGLE_CLIENT_SECRET,
	RESEND_API_KEY,
	VERCEL_ENV
} from '$app/env/private';
import { betterAuth } from 'better-auth/minimal';
import { sveltekitCookies } from 'better-auth/svelte-kit';
import { waitUntil } from '@vercel/functions';
import { getRequestEvent } from '$app/server';
import { createDbUsageStore } from '#lib/server/ai/store.ts';
import { authOptions } from '#lib/server/auth-options.ts';
import { db } from '#lib/server/db/index.ts';
import { createMailer, mailConfig } from '#lib/server/mail.ts';

// Google is switched on only when both its id and secret are set, so a missing OAuth client means "no button",
// never a half-configured sign-in.
const google =
	GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET
		? { clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET }
		: undefined;
const config = mailConfig({ key: RESEND_API_KEY, from: EMAIL_FROM, vercelEnv: VERCEL_ENV });

/** Sign-in methods that are actually configured (for the sign-in pages). 'email' needs a working mailer. */
export const enabledProviders: Array<'google' | 'email'> = [
	...(google ? (['google'] as const) : []),
	...(config ? (['email'] as const) : [])
];

export const auth = betterAuth({
	...authOptions({
		db,
		baseURL: ORIGIN,
		secret: BETTER_AUTH_SECRET,
		google,
		mail:
			config &&
			createMailer({
				config,
				usage: createDbUsageStore(db),
				secret: BETTER_AUTH_SECRET ?? 'build'
			}),
		background: VERCEL_ENV ? waitUntil : undefined
	}),
	plugins: [
		sveltekitCookies(getRequestEvent) // make sure this is the last plugin in the array
	]
});
