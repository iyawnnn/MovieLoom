// Shared building blocks: visibility rules (SPEC FR-D1..D4), the FilmSummary projection and the image lookups.
import { and, eq, ne, sql, type SQL } from 'drizzle-orm';
import type { FilmSummary } from '../../types';
import { films, related } from '../db/schema';
import { whenTmdb } from '../providers';
import { imageUrl } from './images';

export interface CatalogOptions {
	/** Show films flagged `mature` (canon films with a Mature badge). Default off. */
	includeMature?: boolean;
	/** Admit tier B ("not yet rated") to shelves and browse. Search and direct links always reach B. */
	includeUnrated?: boolean;
}

export const MAX_LIMIT = 20;
export const clampLimit = (n: number | undefined, fallback = MAX_LIMIT) =>
	Math.min(Math.max(Math.trunc(n ?? fallback) || fallback, 1), 100);
export const clampOffset = (n: number | undefined) => Math.max(Math.trunc(n ?? 0) || 0, 0);

/** Tier C never passes. Shelves/browse: tier A (plus B on opt-in). Search: A and B. Mature hidden unless opted in. */
export function visible(o: CatalogOptions, { allowB = false } = {}): SQL {
	const tier = allowB || o.includeUnrated ? ne(films.tier, 'C') : eq(films.tier, 'A');
	return and(tier, o.includeMature ? undefined : eq(films.mature, false))!;
}

// Qualified by hand: inside a select list drizzle drops table prefixes, which would make `id` ambiguous here.
const imageKey = (kind: 'poster' | 'backdrop') =>
	sql<
		number | null
	>`(select i.id from images i where i.film_id = films.id and i.kind = ${kind} and i.source_url is not null and ${whenTmdb(
		() => sql`true`,
		() => sql`i.provider <> 'tmdb'`
	)} order by i.provider, i.id limit 1)`;

export const posterKey = imageKey('poster');
export const backdropKey = imageKey('backdrop');
/** Sort key that puts films with a poster first (image-led shelves). */
export const posterFirst = sql`(${posterKey}) is null`;

export const summaryCols = {
	id: films.id,
	title: films.titleOriginal,
	titleEn: films.titleEn,
	year: films.year,
	genres: films.genres,
	tier: films.tier,
	mature: films.mature,
	poster: posterKey,
	backdrop: imageKey('backdrop')
};

export function toSummary(r: {
	id: string;
	title: string;
	titleEn: string | null;
	year: number | null;
	genres: string[];
	tier: 'A' | 'B' | 'C';
	mature: boolean;
	poster: number | null;
	backdrop: number | null;
}): FilmSummary {
	const { poster, backdrop, ...rest } = r;
	return {
		...rest,
		posterUrl: imageUrl(r.id, 'poster', poster),
		backdropUrl: imageUrl(r.id, 'backdrop', backdrop)
	};
}

/** Edges from TMDB count only while TMDB is on; every reader of `related` adds this to its filter. */
export const relatedUsable = () =>
	whenTmdb(
		() => sql`true`,
		() => sql`${related.source} <> 'tmdb'`
	);
