import { errorLabel } from '#lib/server/security.ts';
import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.ts';
import { getHomeShelvesPage, HOME_FIRST_PAGE } from '#lib/server/catalog/index.ts';
import { getForYou, type ForYouItem } from '#lib/server/library/for-you.ts';
import { applyCache, catalogOptions } from '#lib/seo.ts';
import { getHeroDetails } from '#lib/server/catalog/hero.ts';
import { listFranchises, type FranchiseCard } from '#lib/server/franchise/queries.ts';
import type { FilmSummary, HeroFilm, Shelf } from '#lib/types.ts';

const FRANCHISES_SHOWN = 12;

export const load: PageServerLoad = async ({ cookies, locals, setHeaders }) => {
	const o = catalogOptions(cookies);
	let shelves: Shelf[] = [];
	let next: number | null = null;
	let failed = false;
	try {
		// Only the first few shelves are built here; the rest arrive from /api/shelves as the visitor scrolls.
		({ shelves, next } = await getHomeShelvesPage(db, o, 0, HOME_FIRST_PAGE));
	} catch (e) {
		failed = true;
		console.error('home shelves failed', errorLabel(e));
	}
	// Signed-in only, derived from the user's own library; a failure just hides the shelf.
	let forYou: ForYouItem[] = [];
	if (locals.user) {
		try {
			forYou = await getForYou(db, locals.user.id, o);
		} catch (e) {
			console.error('for-you failed', errorLabel(e));
		}
	}
	// Collections are a bonus row: a failure leaves it out. The list is shared, so it never carries Mature artwork.
	let franchises: FranchiseCard[] = [];
	if (!failed) {
		try {
			const all = await listFranchises(db);
			franchises = [
				...all.filter((f) => f.kind === 'universe'),
				...all.filter((f) => f.kind !== 'universe')
			]
				.filter((f) => f.films > 0)
				.slice(0, FRANCHISES_SHOWN);
		} catch (e) {
			console.error('home franchises failed', errorLabel(e));
		}
	}
	applyCache(setHeaders, locals, o, failed);

	// The carousel shows the first few films that have a backdrop, in shelf order (so the choice stays data-derived).
	const seen = new Set<string>();
	const heroes: FilmSummary[] = [];
	for (const shelf of shelves)
		for (const film of shelf.films) {
			if (heroes.length < 8 && film.backdropUrl && !seen.has(film.id)) {
				seen.add(film.id);
				heroes.push(film);
			}
		}
	// Without any backdrop the first film still opens the page (on the dark canvas) rather than an empty-catalog message.
	if (!heroes.length) {
		const first = shelves.flatMap((s) => s.films)[0];
		if (first) heroes.push(first);
	}
	// Hero text is a nicety: if it fails the hero still shows title and artwork.
	let details: Awaited<ReturnType<typeof getHeroDetails>> = {};
	try {
		details = await getHeroDetails(
			db,
			heroes.map((h) => h.id)
		);
	} catch (e) {
		console.error('hero details failed', errorLabel(e));
	}
	const heroFilms: HeroFilm[] = heroes.map((h) => ({
		...h,
		overview: details[h.id]?.overview ?? null,
		cast: details[h.id]?.cast ?? [],
		castTotal: details[h.id]?.castTotal ?? 0
	}));
	return { shelves, next, heroes: heroFilms, failed, forYou, franchises };
};
