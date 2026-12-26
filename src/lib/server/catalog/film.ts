// Film detail page data (SPEC film page, FR-C5 provenance, FR-F1 verified series order, trailer 30-day rule).
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type { FilmSummary } from '../../types';
import {
	canon,
	credits,
	filmText,
	films,
	people,
	related,
	series,
	seriesMembers,
	trailers
} from '../db/schema';
import type { Db } from '../db/types';
import { tmdbInfo, type TmdbInfo } from './tmdb';
import {
	displayTitle,
	summaryCols,
	toSummary,
	visible,
	relatedUsable,
	type CatalogOptions
} from './common';

export interface FilmDetailOptions extends CatalogOptions {
	/** Admin only: tier C films are otherwise invisible everywhere. */
	allowTierC?: boolean;
}

export interface Person {
	id: string;
	name: string;
}

export interface FilmDetail extends FilmSummary {
	synopsis: string | null;
	/** The Wikipedia lead (CC BY-SA) with its page link, when we hold one. */
	lead: { text: string; url: string; license: string | null } | null;
	/** TMDB's text, keywords and credits; null while TMDB is off or the film has no record. */
	tmdb: TmdbInfo | null;
	runtime: number | null;
	countries: string[];
	languages: string[];
	credits: { directors: Person[]; cast: Person[] };
	trailer: { videoId: string; status: 'official' | 'filmmaker' } | null;
	series: {
		id: string;
		name: string;
		/** Verified members carry an ordinal and come first; unverified ones are listed by year with `ordinal: null`. */
		members: { id: string; title: string; year: number | null; ordinal: number | null }[];
	} | null;
	related: FilmSummary[];
	canon: { reason: string; sourceUrl: string } | null;
	/** films.src: field -> source and date, for attribution. */
	sources: Record<string, unknown>;
}

const TRAILER_MAX_AGE_DAYS = 30;
const RELATED_LIMIT = 12;

/** The newest validated official or filmmaker trailer (at most 30 days old), as a one-row query. */
/** A trailer we may play: from a verified channel and checked recently enough. */
export const freshTrailer = () =>
	and(
		inArray(trailers.status, ['official', 'filmmaker']),
		sql`${trailers.validatedAt} >= now() - make_interval(days => ${TRAILER_MAX_AGE_DAYS})`
	);

export const trailerQuery = (db: Db, id: string) =>
	db
		.select({ videoId: trailers.videoId, status: trailers.status })
		.from(trailers)
		.where(and(eq(trailers.filmId, id), freshTrailer()))
		.orderBy(desc(trailers.validatedAt), asc(trailers.videoId))
		.limit(1);

export async function getFilm(
	db: Db,
	id: string,
	o: FilmDetailOptions = {}
): Promise<FilmDetail | null> {
	const [row] = await db
		.select({
			...summaryCols,
			synopsis: films.synopsis,
			runtime: films.runtime,
			countries: films.countries,
			languages: films.languages,
			src: films.src
		})
		.from(films)
		.where(eq(films.id, String(id)));
	if (!row || (row.tier === 'C' && !o.allowTierC)) return null;

	const [creditRows, [trailerRow], [membership], relatedRows, [canonRow], [leadRow], tmdb] =
		await Promise.all([
			db
				.select({ id: people.id, name: people.name, role: credits.role })
				.from(credits)
				.innerJoin(people, eq(people.id, credits.personId))
				.where(and(eq(credits.filmId, id), inArray(credits.role, ['director', 'cast'])))
				.orderBy(sql`${credits.billing} asc nulls last`, asc(people.name), asc(people.id)),
			trailerQuery(db, id),
			db
				.select({ id: series.id, name: series.name })
				.from(seriesMembers)
				.innerJoin(series, eq(series.id, seriesMembers.seriesId))
				.where(eq(seriesMembers.filmId, id))
				.orderBy(asc(series.id))
				.limit(1),
			db
				.select(summaryCols)
				.from(related)
				.innerJoin(films, eq(films.id, related.relatedId))
				.where(and(eq(related.filmId, id), visible(o), relatedUsable()))
				.groupBy(films.id)
				.orderBy(desc(sql`max(${related.score})`), asc(films.id))
				.limit(RELATED_LIMIT),
			db
				.select({ reason: canon.reason, sourceUrl: canon.sourceUrl })
				.from(canon)
				.where(eq(canon.filmId, id)),
			db
				.select({ text: filmText.lead, url: filmText.pageUrl, license: filmText.license })
				.from(filmText)
				.where(eq(filmText.filmId, id)),
			tmdbInfo(db, id)
		]);

	const members = membership
		? await db
				.select({
					id: films.id,
					title: displayTitle,
					year: films.year,
					ordinal: sql<
						number | null
					>`case when ${seriesMembers.verified} then ${seriesMembers.ordinal} end`
				})
				.from(seriesMembers)
				.innerJoin(films, eq(films.id, seriesMembers.filmId))
				.where(
					and(
						eq(seriesMembers.seriesId, membership.id),
						o.allowTierC ? undefined : sql`${films.tier} <> 'C'`
					)
				)
				.orderBy(
					sql`case when ${seriesMembers.verified} then 0 else 1 end`,
					asc(seriesMembers.ordinal),
					sql`${films.year} asc nulls last`,
					asc(films.id)
				)
		: [];

	const { synopsis, runtime, countries, languages, src, ...summary } = row;
	const shown = toSummary(summary);
	return {
		...shown,
		// Wikidata leaves many films without a genre label; TMDB's fill the gap while it is on.
		genres: shown.genres.length ? shown.genres : (tmdb?.genres ?? []),
		tmdb,
		synopsis,
		lead: leadRow?.text.trim() ? { ...leadRow, text: leadRow.text.trim() } : null,
		runtime,
		countries,
		languages,
		credits: {
			directors: creditRows
				.filter((c) => c.role === 'director')
				.map(({ id, name }) => ({ id, name })),
			cast: creditRows.filter((c) => c.role === 'cast').map(({ id, name }) => ({ id, name }))
		},
		trailer: trailerRow
			? { videoId: trailerRow.videoId, status: trailerRow.status as 'official' | 'filmmaker' }
			: null,
		series: membership ? { ...membership, members } : null,
		related: relatedRows.map((r) => toSummary(r)),
		canon: canonRow ?? null,
		sources: (src ?? {}) as Record<string, unknown>
	};
}
