import { errorLabel } from '#lib/server/security.ts';
import type { PageServerLoad } from './$types';
import { BLOB_PUBLIC_URL } from '$app/env/private';
import { db } from '#lib/server/db/index.ts';
import { getHomeShelves } from '#lib/server/catalog/index.ts';
import { applyCache, catalogOptions } from '#lib/seo.ts';
import type { FilmSummary, Shelf } from '#lib/types.ts';

export const load: PageServerLoad = async ({ cookies, locals, setHeaders }) => {
	const o = catalogOptions(cookies, BLOB_PUBLIC_URL);
	let shelves: Shelf[] = [];
	let failed = false;
	try {
		shelves = await getHomeShelves(db, o);
	} catch (e) {
		failed = true;
		console.error('home shelves failed', errorLabel(e));
	}
	applyCache(setHeaders, locals, o, failed);

	// The hero is the first film with a backdrop (then a poster) in shelf order, shown with the reason of its shelf.
	const all = shelves.flatMap((s) => s.films.map((film) => ({ film, shelf: s })));
	const pick =
		all.find((x) => x.film.backdropUrl) ?? all.find((x) => x.film.posterUrl) ?? all[0] ?? null;
	const hero: { film: FilmSummary; why: string } | null = pick
		? { film: pick.film, why: `From ${pick.shelf.title}: ${pick.shelf.reason}` }
		: null;
	return { shelves, hero, failed };
};
