// Home discovery categories. A category is a rule over evidence (a TMDB list, keywords, genres, a date window, an audience
// floor) plus a ranking; the films come from the catalog at request time and the reason shown says what the rule is.
// Nothing here names a film. A category with too few films for a row is dropped (min), never padded.
import { and, asc, desc, sql, type SQL } from 'drizzle-orm';
import { discoverList, films } from '../db/schema';
import type { Db } from '../db/types';
import type { FilmSummary } from '../../types';
import {
	MAX_LIMIT,
	summaryCols,
	toSummary,
	unwatched,
	visible,
	posterFirst,
	type CatalogOptions
} from '../catalog/common';
import { englishBoost, popularityCol, qualityScore, ratingVotesCol } from '../catalog/quality';
import { CONCEPTS, RELEASE, mindKindsScore, wellRated } from './concepts';

export interface Category {
	id: string;
	title: string;
	/** The rule, in words a visitor can check. */
	reason: string;
	variant: 'landscape' | 'poster';
	/** Fewer films than this and the row is not shown. */
	min: number;
	/** An ordered TMDB list (discover_list) this category reads instead of ranking by quality. */
	list?: string;
	where: (now: Date) => SQL;
	order: SQL[];
	/** Home rows: `core` rows always show; the others rotate, led by what the viewer likes (facets are model.ts facets). */
	core?: boolean;
	facets?: string[];
}

const votes = (n: number) => sql`${ratingVotesCol} >= ${n}`;
const byQuality = [desc(sql`${qualityScore} + ${englishBoost}`)];

export const CATEGORIES: Category[] = [
	{
		id: 'trending',
		title: 'Trending Now',
		reason: "TMDB's trending films this week, in TMDB's order.",
		variant: 'landscape',
		min: 6,
		core: true,
		list: 'trending',
		where: () => sql`true`,
		order: []
	},
	{
		id: 'new-releases',
		title: 'New Releases',
		reason:
			'Released in the last six months, with enough TMDB votes or buzz to be widely seen; most popular first.',
		variant: 'landscape',
		min: 6,
		core: true,
		where: (now) =>
			sql`${RELEASE.new(now)} and (${ratingVotesCol} >= 30 or ${popularityCol} >= 15)`,
		order: [desc(sql`coalesce(${popularityCol}, 0)`)]
	},
	{
		id: 'top-rated',
		title: 'Top Rated',
		reason:
			'Rated 7.5 or higher by at least 2,500 TMDB voters, ranked by weighted rating so a few votes cannot win.',
		variant: 'poster',
		min: 8,
		core: true,
		where: () => wellRated(2500, 7.5),
		order: byQuality
	},
	{
		id: 'upcoming',
		title: 'Coming Soon',
		reason:
			"Not out yet and among TMDB's most anticipated theatrical releases, soonest popular first.",
		variant: 'landscape',
		min: 6,
		core: true,
		list: 'upcoming',
		where: (now) => RELEASE.upcoming(now),
		order: []
	},
	{
		id: 'mind-bending',
		title: 'Mind-Bending Movies',
		reason:
			'Thrillers, mysteries, science fiction and dramas tagged with more than one mind-bending theme on TMDB (unreliable narrators, shifting reality, identity, time, memory) and rated 6.8 or higher by at least 1,000 voters. A twist tag alone is not enough.',
		variant: 'landscape',
		min: 6,
		facets: ['concept:mind_bending', 'genre:thriller', 'genre:mystery', 'genre:science fiction'],
		where: () => sql`${CONCEPTS.mind_bending.has()} and ${wellRated(1000, 6.8)}`,
		// Thematic fit (how many kinds of theme, up to three) counts, but a well-liked, widely seen film outranks a barely-seen one
		// that happens to carry more tags.
		order: [
			desc(sql`0.35 * least(${mindKindsScore()}, 3) / 3.0 + ${qualityScore} + ${englishBoost}`)
		]
	},
	{
		id: 'psychological-thrillers',
		title: 'Psychological Thrillers',
		reason:
			'Thrillers tagged psychological, paranoia or mental illness on TMDB, with at least 500 votes.',
		variant: 'landscape',
		min: 6,
		facets: ['concept:psychological_thriller', 'genre:thriller', 'genre:mystery', 'genre:crime'],
		where: () => sql`${CONCEPTS.psychological_thriller.has()} and ${votes(500)}`,
		order: byQuality
	},
	{
		id: 'romcoms-recent',
		title: 'Modern Rom-Coms',
		reason:
			'Romantic comedies (comedy and romance are their main genres) from the last ten years with at least 300 TMDB votes; best weighted rating first.',
		variant: 'landscape',
		min: 6,
		facets: ['concept:romcom', 'genre:romance', 'genre:comedy'],
		where: (now) => sql`${CONCEPTS.romcom.has()} and ${RELEASE.since(10, now)} and ${votes(300)}`,
		order: byQuality
	},
	{
		id: 'romcoms-throwbacks',
		title: 'Rom-Com Throwbacks',
		reason:
			'Romantic comedies from 1995 to 2009 with at least 800 TMDB votes; the best known and best liked first.',
		variant: 'landscape',
		min: 6,
		facets: ['concept:romcom', 'genre:romance', 'genre:comedy', 'decade:2000', 'decade:1990'],
		where: () =>
			sql`${CONCEPTS.romcom.has()} and ${films.year} between 1995 and 2009 and ${votes(800)}`,
		order: byQuality
	},
	{
		id: 'comfort',
		title: 'Comfort Movies',
		reason:
			'Warm genres (comedy, family, animation, romance, music, adventure) rated PG-13 or below, rated 7 or higher by at least 1,500 voters, tagged lighthearted, friendship or similar or made for families, and never a thriller, horror, crime or war film.',
		variant: 'landscape',
		min: 6,
		facets: ['concept:comfort', 'genre:comedy', 'genre:family', 'genre:animation', 'genre:romance'],
		where: () => CONCEPTS.comfort.has(),
		order: byQuality
	},
	{
		id: 'horror-realistic',
		title: 'Grounded Horror',
		reason:
			'Horror whose TMDB keywords and plot summary mention no ghosts, demons, curses, monsters or other supernatural elements.',
		variant: 'landscape',
		min: 6,
		facets: ['genre:horror', 'genre:thriller'],
		where: () => sql`${CONCEPTS.non_supernatural_horror.has()} and ${votes(300)}`,
		order: byQuality
	},
	{
		id: 'beyond-reality',
		title: 'Beyond Reality',
		reason:
			'Science fiction and fantasy that at least 2,500 TMDB voters rated 7 or higher: other worlds, other times, other rules.',
		variant: 'landscape',
		min: 6,
		facets: ['genre:science fiction', 'genre:fantasy', 'genre:adventure'],
		where: () => CONCEPTS.beyond_reality.has(),
		order: byQuality
	},
	{
		id: 'filipino-cinema',
		title: 'Filipino Cinema',
		reason:
			'Films made only in the Philippines (a co-production shot there is not Filipino cinema); widely rated and well-liked first.',
		variant: 'landscape',
		min: 6,
		facets: ['origin:ph', 'genre:drama'],
		where: () =>
			sql`('Philippines' = any(${films.countries}) and cardinality(${films.countries}) = 1)`,
		order: [desc(qualityScore), posterFirst]
	}
];

/** Always on the home page, in this order. */
export const CORE_IDS = CATEGORIES.filter((c) => c.core).map((c) => c.id);
/** Rotating rows: how many of them a visit shows. */
export const SECONDARY_SHOWN = 6;

/** The film's place in an ordered TMDB list; null when it is not on it. */
const listRank = (list: string) =>
	sql`(select d.rank from ${discoverList} d where d.list = ${list} and d.film_id = films.id)`;

export const findCategory = (id: string | undefined) => CATEGORIES.find((c) => c.id === id);

/** Who is in a category and in what order: one definition for the home row and its "See all" page. */
export const categoryWhere = (o: CatalogOptions, c: Category, now = new Date()): SQL =>
	and(
		visible(o),
		c.where(now),
		c.list ? sql`${listRank(c.list)} is not null` : undefined,
		unwatched(o.hideWatchedBy)
	)!;
export const categoryOrder = (c: Category): SQL[] => (c.list ? [asc(listRank(c.list))] : c.order);

/** Films of one category, best first. */
export async function loadCategory(
	db: Db,
	o: CatalogOptions,
	c: Category,
	now = new Date(),
	limit = MAX_LIMIT
): Promise<FilmSummary[]> {
	const rows = await db
		.select(summaryCols)
		.from(films)
		.where(categoryWhere(o, c, now))
		.orderBy(...categoryOrder(c), asc(films.id))
		.limit(limit);
	return rows.map((r) => toSummary(r));
}

/** Every film's place in a category before anything is hidden for a viewer, so a filtered list can still show true positions. */
export async function categoryPlaces(
	db: Db,
	o: CatalogOptions,
	c: Category
): Promise<Map<string, number>> {
	const rows = await db
		.select({ id: films.id })
		.from(films)
		.where(categoryWhere({ ...o, hideWatchedBy: undefined }, c))
		.orderBy(...categoryOrder(c), asc(films.id));
	return new Map(rows.map((r, i) => [r.id, i + 1]));
}
