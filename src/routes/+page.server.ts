import { errorLabel } from '#lib/server/security.ts';
import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.ts';
import { getHomeShelves } from '#lib/server/catalog/index.ts';
import { getForYou, type ForYouItem } from '#lib/server/library/for-you.ts';
import { applyCache, catalogOptions } from '#lib/seo.ts';
import { getHeroDetails } from '#lib/server/catalog/hero.ts';
import type { FilmSummary, HeroFilm, Shelf } from '#lib/types.ts';

export const load: PageServerLoad = async ({ cookies, locals, setHeaders }) => {
	const o = catalogOptions(cookies);
	let shelves: Shelf[] = [];
	let failed = false;
	try {
		shelves = await getHomeShelves(db, o);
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
	return { shelves, heroes: heroFilms, failed, forYou };
};
