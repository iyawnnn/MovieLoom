// Shared building blocks: visibility rules, the FilmSummary projection and the image lookups.
import { and, eq, ne, sql, type SQL } from 'drizzle-orm';
import type { FilmSummary, MediaKind, MediaScope } from '../../types';
import { films, related } from '../db/schema';
import { whenTmdb } from '../providers';
import { imageUrl } from './images';
import { certificationCol, ratingScoreCol, ratingVotesCol, toRating, voteFloor } from './quality';

export interface CatalogOptions {
	/** Admit tier B ("not yet rated") to shelves and browse. Search and direct links always reach B. */
	includeUnrated?: boolean;
	/** Leave out what this account has watched: Discover, recommendation categories and related titles. Charts (`core`), search, collections and the Library ignore it. */
	hideWatchedBy?: string;
	/** Films, shows or both. Films when left out, so a query written without shows in mind never returns one. */
	kind?: MediaScope;
}

/** The kind condition every list carries: films unless the caller asked for something else. */
export const ofKind = (kind: MediaScope = 'film'): SQL | undefined =>
	kind === 'all' ? undefined : sql`films.kind = ${kind}`;

/** Not in this account's watch history. Undefined (no condition) for a guest. */
export const unwatched = (userId: string | undefined): SQL | undefined =>
	userId === undefined
		? undefined
		: sql`not exists (select 1 from watch_events w where w.user_id = ${userId} and w.film_id = films.id)`;

export const MAX_LIMIT = 20;
export const clampLimit = (n: number | undefined, fallback = MAX_LIMIT) =>
	Math.min(Math.max(Math.trunc(n ?? fallback) || fallback, 1), 100);
export const clampOffset = (n: number | undefined) => Math.max(Math.trunc(n ?? 0) || 0, 0);

/**
 * A mature-rated film is shown by default only with evidence that it is mainstream cinema: on a curated canon list, widely
 * documented (Wikipedia language editions), or rated by a real audience on TMDB. R-rated mainstream films are legitimate
 * and discoverable; a mature film nothing vouches for stays hidden (unknown is not a pass). Explicit adult content is
 * tier C and never reaches this point.
 */
export const MAINSTREAM = sql`(coalesce((films.src->'sitelinks'->>'value')::int, 0) >= 25
	or exists (select 1 from canon c where c.film_id = films.id)
	or ${whenTmdb(
		() =>
			sql`exists (select 1 from film_tmdb t where t.film_id = films.id and (t.vote_count >= ${voteFloor(300)} or t.popularity >= 15))`,
		() => sql`false`
	)})`;

/** Tier C never passes, and shows only when `o.kind` asks for them. Shelves/discover: tier A (plus B on opt-in). Search: A and B. */
export function visible(o: CatalogOptions, { allowB = false, named = false } = {}): SQL {
	const tier = allowB || o.includeUnrated ? ne(films.tier, 'C') : eq(films.tier, 'A');
	// `named`: the viewer opened this collection (a franchise or series page), so its films are listed by name; only tier C stays out.
	return and(
		tier,
		ofKind(o.kind),
		named ? undefined : sql`(${films.mature} = false or ${MAINSTREAM})`
	)!;
}

// Qualified by hand: inside a select list drizzle drops table prefixes, which would make `id` ambiguous here.
export const imageKey = (kind: 'poster' | 'backdrop' | 'card' | 'logo') =>
	sql<
		string | null
	>`(select i.source_url from images i where i.film_id = films.id and i.kind = ${kind} and i.source_url is not null and ${whenTmdb(
		() => sql`true`,
		() => sql`i.provider <> 'tmdb'`
	)} order by i.provider, i.id limit 1)`;

export const posterKey = imageKey('poster');
export const backdropKey = imageKey('backdrop');
/** Sort key that puts films with a poster first (image-led shelves). */
export const posterFirst = sql`(${posterKey}) is null`;

/** The title a viewer reads: the English distribution title when one is stored, else the original (never translated by us). */
export const displayTitle = sql<string>`coalesce(${films.titleEn}, ${films.titleOriginal})`;
/** The original title, only when it differs from the displayed one: secondary text and a search alias. */
export const otherTitle = sql<
	string | null
>`case when ${films.titleEn} is not null and ${films.titleEn} <> ${films.titleOriginal} then ${films.titleOriginal} end`;

const showCol = <T>(col: 'seasons' | 'mini') =>
	sql<T | null>`(select d.${sql.raw(col)} from show_details d where d.film_id = films.id)`;

export const summaryCols = {
	id: films.id,
	kind: films.kind,
	seasons: showCol<number>('seasons'),
	mini: showCol<boolean>('mini'),
	title: displayTitle,
	titleOriginal: otherTitle,
	year: films.year,
	genres: films.genres,
	tier: films.tier,
	mature: films.mature,
	poster: posterKey,
	backdrop: backdropKey,
	card: imageKey('card'),
	ratingScore: ratingScoreCol,
	ratingVotes: ratingVotesCol,
	certification: certificationCol
};

export function toSummary(r: {
	id: string;
	kind: MediaKind;
	seasons?: number | null;
	mini?: boolean | null;
	title: string;
	titleOriginal: string | null;
	year: number | null;
	genres: string[];
	tier: 'A' | 'B' | 'C';
	mature: boolean;
	poster: string | null;
	backdrop: string | null;
	card?: string | null;
	ratingScore?: number | null;
	ratingVotes?: number | null;
	certification?: string | null;
}): FilmSummary {
	const { poster, backdrop, card, ratingScore, ratingVotes, seasons, mini, ...rest } = r;
	return {
		...rest,
		...(r.kind === 'show' ? { seasons: seasons ?? null, mini: !!mini } : {}),
		rating: toRating(ratingScore ?? null, ratingVotes ?? null),
		certification: r.certification ?? null,
		posterUrl: imageUrl(r.id, 'poster', poster),
		backdropUrl: imageUrl(r.id, 'backdrop', backdrop),
		cardUrl: card ? imageUrl(r.id, 'backdrop', card) : null
	};
}

/** Edges from TMDB count only while TMDB is on; every reader of `related` adds this to its filter. */
export const relatedUsable = () =>
	whenTmdb(
		() => sql`true`,
		() => sql`${related.source} <> 'tmdb'`
	);
