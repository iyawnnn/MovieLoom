import { and, asc, count, desc, sql, type SQL } from 'drizzle-orm';
import { MAIN_GENRES } from '../../genres';
import type { FilmSummary, MediaKind } from '../../types';
import { films } from '../db/schema';
import type { Db } from '../db/types';
import { categoryOrder, categoryWhere, type Category } from '../discover/categories';
import { hasGenre, RELEASE } from '../discover/concepts';
import { whenTmdb } from '../providers';
import {
	clampLimit,
	clampOffset,
	summaryCols,
	toSummary,
	unwatched,
	visible,
	type CatalogOptions
} from './common';
import { popularScore, ratingScoreCol, ratingVotesCol, weightedRating } from './quality';

export type BrowseSort = 'popular' | 'new' | 'top' | 'upcoming' | 'seasons' | 'year-asc' | 'title';

// An average is trusted from this many votes on; below it a film sorts after every film that has them.
const MIN_VOTES = 100;
const ORDER: Record<BrowseSort, SQL[]> = {
	popular: [desc(popularScore)],
	// Out already, latest first; films without a full release date follow by year, and unreleased ones close the list.
	new: [
		sql`(coalesce(${films.releaseDate}, make_date(${films.year}, 1, 1)) > current_date) asc nulls last`,
		sql`${films.releaseDate} desc nulls last`,
		sql`${films.year} desc nulls last`
	],
	top: [
		sql`(coalesce(${ratingVotesCol}, 0) >= ${MIN_VOTES}) desc`,
		sql`${weightedRating} desc nulls last`
	],
	upcoming: [sql`${films.releaseDate} asc`, desc(popularScore)],
	/** Shows only: the longest-running first. */
	seasons: [
		sql`(select d.seasons from show_details d where d.film_id = films.id) desc nulls last`,
		desc(popularScore)
	],
	'year-asc': [sql`${films.year} asc nulls last`],
	title: [asc(films.titleOriginal)]
};

/** A film by running time, a show by seasons. The keys are what the address holds. */
const seasons = (min: number, max = 999) =>
	sql`exists (select 1 from show_details d where d.film_id = films.id and not d.mini and d.seasons between ${min} and ${max})`;
const LENGTH = {
	'under-90': sql`${films.runtime} < 90`,
	'90-120': sql`${films.runtime} between 90 and 120`,
	'120-150': sql`${films.runtime} between 121 and 150`,
	'over-150': sql`${films.runtime} > 150`,
	mini: sql`exists (select 1 from show_details d where d.film_id = films.id and d.mini)`,
	'1-2': seasons(1, 2),
	'3-5': seasons(3, 5),
	'6-plus': seasons(6)
};
export type LengthKey = keyof typeof LENGTH;

export interface BrowseOptions extends CatalogOptions {
	/** One of MAIN_GENRES, or one of the catalog's own labels. */
	genre?: string;
	year?: number;
	/** First year of the decade, e.g. 1980. */
	decade?: number;
	/** Released earlier than this year. */
	before?: number;
	/** At least this TMDB score, as the cards show it. */
	rating?: number;
	/** TMDB's code for the original language, or a language's name in an older link. */
	language?: string;
	length?: LengthKey;
	country?: string;
	/** A home category: its own rule, and its own order unless `sort` is given. Its charts (`core`) ignore `hideWatchedBy`. */
	category?: Category;
	sort?: BrowseSort;
	limit?: number;
	offset?: number;
}

/**
 * The language a title was made in, as TMDB's code. TMDB files some Philippine films under English although Wikidata lists only
 * Filipino or Tagalog for them, and has no record of others; those count as Filipino ("tl").
 */
export const originalLanguage = sql<string | null>`(case
	when ${films.languages} && array['Filipino', 'Tagalog'] and not 'English' = any(${films.languages}) then 'tl'
	else ${whenTmdb(
		() => sql`(select t.original_language from film_tmdb t where t.film_id = films.id)`,
		() => sql`null`
	)} end)`;

const STEM: Record<string, string> = {
	Animation: 'animat',
	History: 'histor',
	Romance: 'roman',
	War: 'war film'
};
/** One of the filter genres: TMDB's own genres decide, our labels only where TMDB has none (concepts.ts). */
export const inGenre = (name: string) => hasGenre(name, STEM[name] ?? name.toLowerCase());

function matching(o: BrowseOptions): SQL {
	const where: (SQL | undefined)[] = [
		o.category ? categoryWhere(o, o.category) : and(visible(o), unwatched(o.hideWatchedBy))
	];
	if (o.genre)
		where.push(
			MAIN_GENRES.includes(o.genre) ? inGenre(o.genre) : sql`${o.genre} = any(${films.genres})`
		);
	if (o.year) where.push(sql`${films.year} = ${o.year}`);
	if (Number.isInteger(o.decade)) {
		const d = o.decade!;
		where.push(sql`${films.year} >= ${d} and ${films.year} < ${d + 10}`);
	}
	if (o.before) where.push(sql`${films.year} < ${o.before}`);
	// The score as a card prints it: one decimal, and none below five votes (toRating).
	if (o.rating)
		where.push(sql`${ratingVotesCol} >= 5 and round(${ratingScoreCol}::numeric, 1) >= ${o.rating}`);
	if (o.language)
		where.push(
			o.language.length <= 3
				? sql`${originalLanguage} = ${o.language}`
				: sql`${o.language} = any(${films.languages})`
		);
	if (o.length) where.push(LENGTH[o.length]);
	if (o.country) where.push(sql`${o.country} = any(${films.countries})`);
	return and(...where)!;
}

export async function browseFilms(
	db: Db,
	o: BrowseOptions = {}
): Promise<{ films: FilmSummary[]; total: number }> {
	const cond = and(matching(o), o.sort === 'upcoming' ? RELEASE.upcoming() : undefined);
	const order = o.category && !o.sort ? categoryOrder(o.category) : ORDER[o.sort ?? 'popular'];
	const [rows, [{ n }]] = await Promise.all([
		db
			.select(summaryCols)
			.from(films)
			.where(cond)
			.orderBy(...order, asc(films.id))
			.limit(clampLimit(o.limit))
			.offset(clampOffset(o.offset)),
		db.select({ n: count() }).from(films).where(cond)
	]);
	return { films: rows.map((r) => toSummary(r)), total: n };
}

/**
 * One title at random from a filtered view: out already, and not one this account has watched. `recent` is what was picked
 * before, oldest first: those come up again only when nothing else is left, the oldest first.
 */
export async function pickTitle(
	db: Db,
	o: Omit<BrowseOptions, 'sort'>,
	recent: string[] = []
): Promise<{ id: string; kind: MediaKind } | null> {
	const seen = sql`array[${sql.join(
		recent.map((id) => sql`${id}`),
		sql`, `
	)}]::text[]`;
	const [t] = await db
		.select({ id: films.id, kind: films.kind })
		.from(films)
		.where(
			and(
				matching(o),
				unwatched(o.hideWatchedBy),
				// With only a year known, not until that year is over.
				sql`coalesce(${films.releaseDate}, make_date(${films.year}, 12, 31)) <= current_date`
			)
		)
		.orderBy(sql`array_position(${seen}, ${films.id}) asc nulls first`, sql`random()`)
		.limit(1);
	return t ?? null;
}
