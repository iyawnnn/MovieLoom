// The collection a film page shows: the franchise the film belongs to, its TMDB collection, or its Wikidata series, with the viewer's progress.
import { franchiseTitle } from './featured';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { FilmSummary } from '../../types';
import { filmsByIds } from '../catalog/by-ids';
import { collectionOfFilm } from './collections';
import { franchiseEntries, franchises, watchEvents } from '../db/schema';
import type { Db } from '../db/types';

export interface FilmCollection {
	name: string;
	href: string;
	/** Every film of it that we hold, the current one included, in the collection's own order. */
	films: FilmSummary[];
	/** Ids the viewer has watched; null when nobody is signed in. */
	watched: string[] | null;
}

export async function filmCollection(
	db: Db,
	filmId: string,
	series: { id: string; name: string; members: { id: string }[] } | null,
	userId?: string
): Promise<FilmCollection | null> {
	const size = sql<number>`(select count(*) from franchise_entries e where e.franchise_slug = ${franchises.slug})`;
	// The closest collection wins: the Avengers films before the whole Marvel universe.
	const [f] = await db
		.select({ slug: franchises.slug, name: franchises.name })
		.from(franchiseEntries)
		.innerJoin(franchises, eq(franchises.slug, franchiseEntries.franchiseSlug))
		.where(eq(franchiseEntries.filmId, filmId))
		.orderBy(size, asc(franchises.slug))
		.limit(1);
	const own = f ? null : await collectionOfFilm(db, filmId);
	const found = own && own.films.length >= 2 ? own : null;
	const ids = f
		? (
				await db
					.select({ id: franchiseEntries.filmId })
					.from(franchiseEntries)
					.where(eq(franchiseEntries.franchiseSlug, f.slug))
					.orderBy(asc(franchiseEntries.position))
			).flatMap((r) => (r.id ? [r.id] : []))
		: (series?.members.map((m) => m.id) ?? []);
	const all = found?.films ?? (await filmsByIds(db, [...new Set(ids)]));
	// A film's page keeps to the films, as long as there are others; a show's lists everything it belongs with.
	const movies = all.filter((x) => x.kind === 'film');
	const films = movies.length > 1 && movies.some((x) => x.id === filmId) ? movies : all;
	if (films.length < 2) return null;
	const shown = films.map((x) => x.id);
	const watched = userId
		? (
				await db
					.selectDistinct({ id: watchEvents.filmId })
					.from(watchEvents)
					.where(and(eq(watchEvents.userId, userId), inArray(watchEvents.filmId, shown)))
			).map((r) => r.id)
		: null;
	return {
		name: (f && franchiseTitle(f)) ?? found?.name ?? series!.name,
		href: f
			? `/franchises/${encodeURIComponent(f.slug)}`
			: (found?.href ?? `/series/${encodeURIComponent(series!.id)}`),
		films,
		watched
	};
}
