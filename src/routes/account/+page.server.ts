import { redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.ts';
import { account } from '#lib/server/db/auth.schema.ts';
import { callbackMessage } from '#lib/auth-form.ts';
import { signedInRecently } from '#lib/server/auth-options.ts';
import { filmsByIds } from '#lib/server/catalog/by-ids.ts';
import { getLibrary } from '#lib/server/library/index.ts';
import { loginHref } from '#lib/library-client.ts';

export const load: PageServerLoad = async ({ locals, url }) => {
	if (!locals.user) redirect(303, loginHref(url.pathname, url.search));
	const [rows, library] = await Promise.all([
		db
			.select({ providerId: account.providerId })
			.from(account)
			.where(eq(account.userId, locals.user.id)),
		getLibrary(db, locals.user.id)
	]);
	const { watched, watchlist, favorites } = library;
	// The banner: a still from their own films, favourites first.
	const mine = [...favorites, ...watched, ...watchlist].filter((f) => !f.mature).map((f) => f.id);
	const film = (await filmsByIds(db, [...new Set(mine)].slice(0, 12))).find((f) => f.backdropUrl);
	return {
		connected: rows.map((r) => r.providerId),
		email: locals.user.email,
		since: locals.user.createdAt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
		counts: { watched: watched.length, watchlist: watchlist.length, favorites: favorites.length },
		scene: film ? { id: film.id, title: film.title, url: film.backdropUrl! } : null,
		// Deleting the account asks for a new sign-in when this one is old.
		recent: !!locals.session && signedInRecently(locals.session),
		callbackError: callbackMessage(url.searchParams.get('error'))
	};
};
