// Home discovery categories. A category is a rule over evidence (a TMDB list, keywords, genres, a date window, an audience
// floor) plus a ranking; the films come from the catalog at request time and the reason shown says what the rule is.
// Nothing here names a film. A category with too few films for a row is dropped (min), never padded.
import { and, asc, desc, sql, type SQL } from 'drizzle-orm';
import { discoverList, films } from '../db/schema';
import type { Db } from '../db/types';
import type { FilmSummary, MediaKind, MediaScope } from '../../types';
import {
	MAX_LIMIT,
	summaryCols,
	toSummary,
	unwatched,
	visible,
	posterFirst,
	type CatalogOptions
} from '../catalog/common';
import {
	englishBoost,
	popularityCol,
	qualityScore,
	ratingVotesCol,
	voteFloor
} from '../catalog/quality';
import { hasGenre, CONCEPTS, RELEASE, mindKindsScore, wellRated } from './concepts';

export interface Category {
	id: string;
	title: string;
	/** The rule, in words a visitor can check. */
	reason: string;
	variant: 'landscape' | 'poster';
	/** Set when the rule only makes sense for one kind. Otherwise the row follows the page: films, shows or both. */
	kind?: MediaKind;
	/** Fewer films than this and the row is not shown. */
	min: number;
	/** An ordered TMDB list (discover_list; a show's is named `tv_…`) this category reads instead of ranking by quality. */
	list?: string;
	where: (now: Date) => SQL;
	order: SQL[];
	/**
	 * `core` rows are charts: they always show, the same for everyone, watched films included. The others are recommendations: they
	 * rotate, led by what the viewer likes (facets are model.ts facets), and leave out what the viewer has watched.
	 */
	core?: boolean;
	facets?: string[];
}

const votes = (n: number) => sql`${ratingVotesCol} >= ${voteFloor(n)}`;
/** One of the catalog's own genre labels (tmdb-discover.ts writes them for shows). */
const labelled = (g: string) => sql`${g} = any(${films.genres})`;
const byQuality = [desc(sql`${qualityScore} + ${englishBoost}`)];

export const CATEGORIES: Category[] = [
	{
		id: 'trending',
		title: 'Trending Now',
		reason: "TMDB's trending titles this week, in TMDB's order.",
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
			'Rated 7.5 or higher by at least 2,500 TMDB voters (750 for a show), ranked by weighted rating so a few votes cannot win.',
		variant: 'poster',
		min: 8,
		core: true,
		where: () => wellRated(2500, 7.5),
		order: byQuality
	},
	{
		id: 'upcoming',
		title: 'Coming Soon',
		reason: "Not out yet and among TMDB's most anticipated releases, soonest popular first.",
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
		kind: 'film',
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
		kind: 'film',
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
		kind: 'film',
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
		kind: 'film',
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
		kind: 'film',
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
		kind: 'film',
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
			'Science fiction and fantasy that at least 2,500 TMDB voters (750 for a show) rated 7 or higher: other worlds, other times, other rules.',
		variant: 'landscape',
		min: 6,
		facets: ['genre:science fiction', 'genre:fantasy', 'genre:adventure'],
		where: () => CONCEPTS.beyond_reality.has(),
		order: byQuality
	},
	{
		id: 'filipino-cinema',
		title: 'Filipino Cinema',
		kind: 'film',
		reason:
			'Films made only in the Philippines (a co-production shot there is not Filipino cinema); widely rated and well-liked first.',
		variant: 'landscape',
		min: 6,
		facets: ['origin:ph', 'genre:drama'],
		where: () =>
			sql`('Philippines' = any(${films.countries}) and cardinality(${films.countries}) = 1)`,
		order: [desc(qualityScore), posterFirst]
	},
	{
		id: 'anime-series',
		title: 'Anime Series',
		kind: 'show',
		reason: 'Animated shows originally in Japanese; best weighted rating first.',
		variant: 'landscape',
		min: 6,
		facets: ['genre:animation', 'genre:fantasy', 'genre:action'],
		where: () => labelled('anime'),
		order: byQuality
	},
	{
		id: 'k-dramas',
		title: 'K-Dramas',
		kind: 'show',
		reason: 'Drama shows made in South Korea; best weighted rating first.',
		variant: 'landscape',
		min: 6,
		facets: ['genre:romance', 'genre:drama', 'genre:thriller'],
		where: () => sql`'South Korea' = any(${films.countries}) and ${hasGenre('Drama', 'drama')}`,
		order: byQuality
	},
	{
		id: 'miniseries',
		title: 'Miniseries',
		kind: 'show',
		reason: 'Shows TMDB lists as a miniseries, so the story ends; best weighted rating first.',
		variant: 'poster',
		min: 6,
		facets: ['genre:drama', 'genre:crime', 'genre:history'],
		where: () => sql`exists (select 1 from show_details d where d.film_id = films.id and d.mini)`,
		order: byQuality
	},
	{
		id: 'filipino-tv',
		title: 'Filipino TV',
		kind: 'show',
		reason: 'Shows made in the Philippines; widely rated and well-liked first.',
		variant: 'landscape',
		min: 6,
		facets: ['origin:ph', 'genre:drama', 'genre:romance'],
		where: () => sql`'Philippines' = any(${films.countries})`,
		order: [desc(qualityScore), posterFirst]
	},
	{
		id: 'crime-series',
		title: 'Crime and Mystery',
		kind: 'show',
		reason:
			'Crime and mystery shows, not animated, that at least 300 TMDB voters rated 7.5 or higher.',
		variant: 'landscape',
		min: 6,
		facets: ['genre:crime', 'genre:mystery', 'genre:thriller'],
		where: () =>
			sql`(${hasGenre('Crime', 'crime')} or ${hasGenre('Mystery', 'mystery')}) and not ${hasGenre('Animation', 'animat')} and ${wellRated(1000, 7.5)}`,
		order: byQuality
	},
	{
		id: 'comedy-series',
		title: 'Comedy Series',
		kind: 'show',
		reason: 'Live-action comedy shows that at least 300 TMDB voters rated 7.5 or higher.',
		variant: 'landscape',
		min: 6,
		facets: ['genre:comedy', 'concept:comfort'],
		where: () =>
			sql`${hasGenre('Comedy', 'comedy')} and not ${hasGenre('Animation', 'animat')} and ${wellRated(1000, 7.5)}`,
		order: byQuality
	}
];

/** Always on the home pages, in this order. */
export const CORE_IDS = CATEGORIES.filter((c) => c.core).map((c) => c.id);
/** What a category covers on a page of this scope. */
export const scopeOfCategory = (c: Category, scope: MediaScope): MediaScope => c.kind ?? scope;
/** Rotating rows: how many of them a visit shows. */
export const SECONDARY_SHOWN = 6;

/**
 * The title's place in an ordered TMDB list; null when it is not on it. Films and shows have a list each, so where both are shown
 * the two number ones come first, then the two number twos.
 */
const listRank = (list: string) =>
	sql`(select d.rank from ${discoverList} d where d.list = (case when films.kind = 'show' then ${'tv_' + list}::text else ${list}::text end) and d.film_id = films.id)`;

export const findCategory = (id: string | undefined) => CATEGORIES.find((c) => c.id === id);

/** Who is in a category and in what order: one definition for the home row and its "See all" page. */
export const categoryWhere = (o: CatalogOptions, c: Category, now = new Date()): SQL =>
	and(
		visible({ ...o, kind: scopeOfCategory(c, o.kind ?? 'film') }),
		c.where(now),
		c.list ? sql`${listRank(c.list)} is not null` : undefined,
		c.core ? undefined : unwatched(o.hideWatchedBy)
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
