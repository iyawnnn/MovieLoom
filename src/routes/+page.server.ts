import { errorLabel } from '#lib/server/security.ts';
import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.ts';
import { getHomeRows, homeOrder, HOME_FIRST_PAGE } from '#lib/server/catalog/index.ts';
import { getForYouShelf, type ForYouShelf } from '#lib/server/personal/recommend.ts';
import { WATCHED } from '#lib/watched.ts';
import { applyCache } from '#lib/seo.ts';
import { getHeroDetails } from '#lib/server/catalog/hero.ts';
import { listFeatured } from '#lib/server/franchise/collections.ts';
import type { FranchiseCard } from '#lib/server/franchise/queries.ts';
import type { FilmSummary, HeroFilm, Shelf } from '#lib/types.ts';

const FRANCHISES_SHOWN = 12;
const HEROES = 6;

export const load: PageServerLoad = async ({ locals, setHeaders, depends }) => {
	depends(WATCHED);
	let shelves: Shelf[] = [];
	let next: number | null = null;
	let failed = false;
	// Signed-in only, derived from the viewer's own signals; a failure just hides the shelf and leaves the order to the daily rotation.
	let forYou: ForYouShelf | null = null;
	if (locals.user) {
		try {
			forYou = await getForYouShelf(db, locals.user.id);
		} catch (e) {
			console.error('for-you failed', errorLabel(e));
		}
	}
	const order = homeOrder(
		forYou?.mode === 'personal' ? forYou.profile : null,
		new Date().toISOString().slice(0, 10)
	);
	try {
		// Only the first few rows are built here; the rest arrive from /api/shelves as the visitor scrolls.
		({ shelves, next } = await getHomeRows(
			db,
			{ hideWatchedBy: locals.user?.id },
			order,
			0,
			HOME_FIRST_PAGE
		));
	} catch (e) {
		failed = true;
		console.error('home shelves failed', errorLabel(e));
	}
	// Collections are a bonus row: a failure leaves it out. The list is shared, so it never carries Mature artwork.
	let franchises: FranchiseCard[] = [];
	if (!failed) {
		try {
			franchises = await listFeatured(db, FRANCHISES_SHOWN);
		} catch (e) {
			console.error('home franchises failed', errorLabel(e));
		}
	}
	applyCache(setHeaders, locals, failed);

	// The carousel shows the first few films that have a backdrop, in shelf order (so the choice stays data-derived).
	const seen = new Set<string>();
	const heroes: FilmSummary[] = [];
	for (const shelf of shelves)
		for (const film of shelf.films) {
			if (heroes.length < HEROES && film.backdropUrl && !seen.has(film.id)) {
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
		logoUrl: details[h.id]?.logoUrl ?? null,
		hasTrailer: details[h.id]?.hasTrailer ?? false
	}));
	return {
		shelves,
		next,
		order,
		heroes: heroFilms,
		failed,
		forYou: forYou ? { mode: forYou.mode, items: forYou.items } : null,
		franchises
	};
};
