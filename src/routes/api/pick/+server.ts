import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { titleHref } from '#lib/media.ts';
import { db } from '#lib/server/db/index.ts';
import { pickTitle } from '#lib/server/catalog/index.ts';
import { findCategory } from '#lib/server/discover/categories.ts';
import { allow } from '#lib/server/ratelimit.ts';
import { errorLabel } from '#lib/server/security.ts';
import { filtersOf, parseBrowse } from '../../discover/params.ts';

/** "Pick one for me": a random title from the view a Discover address describes. Our database only, no provider and no model. */
export const GET: RequestHandler = async ({ url, locals, getClientAddress, setHeaders }) => {
	if (!allow(`pick:${getClientAddress()}`, 20, 10_000)) error(429, 'Slow down');
	const id = url.searchParams.get('category') ?? undefined;
	const category = findCategory(id);
	if (id && !category) error(400, 'Invalid request');
	const params = parseBrowse(url.searchParams, category?.kind);
	const recent = (url.searchParams.get('not') ?? '').split(',').filter(Boolean).slice(-20);
	setHeaders({ 'cache-control': 'private, no-store' });
	try {
		const t = await pickTitle(
			db,
			{
				...filtersOf(params),
				category,
				hideWatchedBy: params.watched ? undefined : locals.user?.id
			},
			recent
		);
		return json(t ? { id: t.id, href: titleHref(t) } : { id: null, href: null });
	} catch (e) {
		console.error('pick failed', errorLabel(e));
		error(503, 'Could not pick a title. Try again in a moment.');
	}
};
