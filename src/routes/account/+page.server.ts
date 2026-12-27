import { redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.ts';
import { account } from '#lib/server/db/auth.schema.ts';
import { callbackMessage } from '#lib/auth-form.ts';
import { signedInRecently } from '#lib/server/auth-options.ts';
import { loginHref } from '#lib/library-client.ts';

export const load: PageServerLoad = async ({ locals, url }) => {
	if (!locals.user) redirect(303, loginHref(url.pathname, url.search));
	const rows = await db
		.select({ providerId: account.providerId })
		.from(account)
		.where(eq(account.userId, locals.user.id));
	return {
		connected: rows.map((r) => r.providerId),
		email: locals.user.email,
		// Deleting the account asks for a new sign-in when this one is old.
		recent: !!locals.session && signedInRecently(locals.session),
		callbackError: callbackMessage(url.searchParams.get('error'))
	};
};
