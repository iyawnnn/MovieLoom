// Audience evidence as SQL: rating, votes, popularity and age rating from film_tmdb, and one quality score for ranking.
// Written as literal `films.id` correlated subqueries (like imageKey in common.ts) so they work in select lists and where
// clauses alike. With TMDB switched off every column is null and the score falls back to Wikipedia reach, as before.
import { sql } from 'drizzle-orm';
import { whenTmdb } from '../providers';

const tmdb = <T>(col: string) =>
	sql<T | null>`${whenTmdb(
		() => sql.raw(`(select t.${col} from film_tmdb t where t.film_id = films.id)`),
		() => sql`null`
	)}`;

export const ratingScoreCol = tmdb<number>('vote_average');
export const ratingVotesCol = tmdb<number>('vote_count');
export const popularityCol = tmdb<number>('popularity');
export const certificationCol = tmdb<string>('certification');

/** Far fewer people rate shows than films on TMDB, so a vote floor written for films asks a show for this share of it. */
const SHOW_SHARE = 0.3;
/** The vote floor `n`, for either kind. */
export const voteFloor = (n: number) =>
	sql`(case when films.kind = 'show' then ${Math.round(n * SHOW_SHARE)}::int else ${n}::int end)`;

/** Wikipedia language editions, the older popularity proxy (0 when unknown). */
const sitelinks = sql`coalesce((films.src->'sitelinks'->>'value')::int, 0)`;

/** The rating alone, 0..10, pulled toward the average when few people voted. Null without votes. */
export const weightedRating = sql<
	number | null
>`((${ratingVotesCol}::float / (${ratingVotesCol} + 1000)) * coalesce(${ratingScoreCol}, 6.4)
	+ (1000.0 / (${ratingVotesCol} + 1000)) * 6.4)`;

/**
 * 0..1. A Bayesian weighted rating (a film with few votes is pulled toward the average, so 9.0 from 40 people cannot outrank
 * an established film) blended with how many people rated it. Relevance is sorted first; this decides among relevant films.
 */
export const qualityScore = sql<number>`coalesce(
	case when ${ratingVotesCol} is not null then
		0.6 * ${weightedRating} / 10
		+ 0.4 * least(ln(1 + ${ratingVotesCol}) / ln(30001), 1)
	end,
	0.25 * least(ln(1 + ${sitelinks}) / ln(121), 1)
)`;

/**
 * A small lift for films originally in English, so general requests lead with them. Other languages are never excluded and a
 * request that names a language or country ("Korean thrillers", "Filipino movies") leaves this out. Zero with TMDB off.
 */
export const englishBoost = sql<number>`${whenTmdb(
	() =>
		sql`(case when (select t.original_language from film_tmdb t where t.film_id = films.id) = 'en' then 0.06 else 0 end)`,
	() => sql`0`
)}`;

/** 0..1. Browse's "Popular": what people are watching now (TMDB popularity, on a log scale), steadied by quality and audience size. */
export const popularScore = sql<number>`(0.6 * ${qualityScore}
	+ 0.4 * least(ln(1 + coalesce(${popularityCol}, 0)) / ln(201), 1))`;

/** For "hidden gems": well rated but not widely seen. Higher is better; films nobody has rated enough score 0. */
export const hiddenGemScore = sql<number>`case
	when ${ratingVotesCol} between 100 and 6000 and ${ratingScoreCol} >= 7 and ${sitelinks} < 60 then ${ratingScoreCol}
	else 0 end`;

/** What a card shows next to a title. Null unless TMDB has a score backed by at least a few votes. */
export function toRating(score: number | null, votes: number | null) {
	return score != null && votes != null && votes >= 5 && score > 0
		? { source: 'TMDB' as const, score: Math.round(score * 10) / 10, votes }
		: null;
}
