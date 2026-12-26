// Home discovery categories. A category is a rule over evidence (a TMDB list, keywords, genres, a date window, an audience
// floor) plus a ranking; the films come from the catalog at request time and the reason shown says what the rule is.
// Nothing here names a film. A category with too few films for a row is dropped (min), never padded.
import { and, asc, desc, eq, sql, type SQL } from 'drizzle-orm';
import { discoverList, films } from '../db/schema';
import type { Db } from '../db/types';
import type { FilmSummary } from '../../types';
import {
	MAX_LIMIT,
	summaryCols,
	toSummary,
	visible,
	posterFirst,
	type CatalogOptions
} from '../catalog/common';
import { popularityCol, qualityScore, ratingVotesCol } from '../catalog/quality';
import { CONCEPTS, RELEASE, hasGenre, wellRated } from './concepts';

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
}

const votes = (n: number) => sql`${ratingVotesCol} >= ${n}`;
const both = (a: [string, string], b: [string, string]) =>
	sql`(${hasGenre(...a)} and ${hasGenre(...b)} and not ${hasGenre('Animation', 'animat')})`;
const COMEDY: [string, string] = ['Comedy', 'comedy'];
const ROMANCE: [string, string] = ['Romance', 'romance'];
const byQuality = [desc(qualityScore)];

export const CATEGORIES: Category[] = [
	{
		id: 'new-releases',
		title: 'New releases',
		reason:
			'Released in the last six months, with enough TMDB votes or buzz to be widely seen; most popular first.',
		variant: 'landscape',
		min: 6,
		where: (now) =>
			sql`${RELEASE.new(now)} and (${ratingVotesCol} >= 30 or ${popularityCol} >= 15)`,
		order: [desc(sql`coalesce(${popularityCol}, 0)`)]
	},
	{
		id: 'trending',
		title: 'Trending this week',
		reason: "TMDB's trending films this week, in TMDB's order.",
		variant: 'poster',
		min: 6,
		list: 'trending',
		where: () => sql`true`,
		order: []
	},
	{
		id: 'top-rated',
		title: 'Top-rated movies',
		reason:
			'Rated 7.5 or higher by at least 2,500 TMDB voters, ranked by weighted rating so a few votes cannot win.',
		variant: 'poster',
		min: 8,
		where: () => wellRated(2500, 7.5),
		order: byQuality
	},
	{
		id: 'upcoming',
		title: 'Upcoming releases',
		reason:
			"Not out yet and among TMDB's most anticipated theatrical releases, soonest popular first.",
		variant: 'poster',
		min: 6,
		list: 'upcoming',
		where: (now) => RELEASE.upcoming(now),
		order: []
	},
	{
		id: 'plot-twists',
		title: 'Movies with great plot twists',
		reason:
			'Tagged with a plot twist or twist ending on TMDB, with at least 500 votes; best weighted rating first.',
		variant: 'landscape',
		min: 6,
		where: () => sql`${CONCEPTS.plot_twist.has()} and ${votes(500)}`,
		order: byQuality
	},
	{
		id: 'psychological-thrillers',
		title: 'Psychological thrillers',
		reason:
			'Thrillers tagged psychological, paranoia or mental illness on TMDB, with at least 500 votes.',
		variant: 'landscape',
		min: 6,
		where: () => sql`${CONCEPTS.psychological_thriller.has()} and ${votes(500)}`,
		order: byQuality
	},
	{
		id: 'romcoms-recent',
		title: 'Recent romantic comedies',
		reason: 'Romantic comedies released in the last three years with at least 100 TMDB votes.',
		variant: 'poster',
		min: 6,
		where: (now) => sql`${both(COMEDY, ROMANCE)} and ${RELEASE.recent(now)} and ${votes(100)}`,
		order: [desc(sql`coalesce(${popularityCol}, 0)`)]
	},
	{
		id: 'romcoms-2000s',
		title: 'Romantic comedies, 2000–2009',
		reason:
			'Romantic comedies released from 2000 to 2009 with at least 800 TMDB votes; best weighted rating first.',
		variant: 'poster',
		min: 6,
		where: () =>
			sql`${both(COMEDY, ROMANCE)} and ${films.year} between 2000 and 2009 and ${votes(800)}`,
		order: byQuality
	},
	{
		id: 'horror-realistic',
		title: 'Horror without the supernatural',
		reason:
			'Horror whose TMDB keywords and plot summary mention no ghosts, demons, curses, monsters or other supernatural elements.',
		variant: 'landscape',
		min: 6,
		where: () => sql`${CONCEPTS.non_supernatural_horror.has()} and ${votes(300)}`,
		order: byQuality
	},
	{
		id: 'scifi-time-travel',
		title: 'Science fiction and time travel',
		reason: 'Science fiction tagged time travel or time loop on TMDB, with at least 500 votes.',
		variant: 'landscape',
		min: 6,
		where: () =>
			sql`${hasGenre('Science Fiction', 'science fiction')} and ${CONCEPTS.time_travel.has()} and ${votes(500)}`,
		order: byQuality
	},
	{
		id: 'feel-good',
		title: 'Feel-good movies',
		reason:
			'Tagged feel-good, heartwarming or uplifting on TMDB and not a thriller, horror, crime or war film.',
		variant: 'poster',
		min: 6,
		where: () => sql`${CONCEPTS.feel_good.has()} and ${votes(500)}`,
		order: byQuality
	},
	{
		id: 'filipino-cinema',
		title: 'Filipino cinema',
		reason:
			'Films made only in the Philippines (a co-production shot there is not Filipino cinema); widely rated and well-liked first.',
		variant: 'landscape',
		min: 6,
		where: () =>
			sql`('Philippines' = any(${films.countries}) and cardinality(${films.countries}) = 1)`,
		order: [...byQuality, posterFirst]
	}
];

/** Films of one category, best first. */
export async function loadCategory(
	db: Db,
	o: CatalogOptions,
	c: Category,
	now = new Date()
): Promise<FilmSummary[]> {
	const base = db.select(summaryCols).from(films);
	const q = c.list
		? base.innerJoin(
				discoverList,
				and(eq(discoverList.filmId, films.id), eq(discoverList.list, c.list))
			)
		: base;
	const rows = await q
		.where(and(visible(o), c.where(now)))
		.orderBy(...(c.list ? [asc(discoverList.rank)] : c.order), asc(films.id))
		.limit(MAX_LIMIT);
	return rows.map((r) => toSummary(r));
}
