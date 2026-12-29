// Film detail page data (field provenance, verified series order, 30-day trailer rule).
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type { FilmSummary } from '../../types';
import {
	canon,
	channels,
	credits,
	filmText,
	films,
	people,
	related,
	series,
	seriesMembers,
	showDetails,
	showSeasons,
	trailers
} from '../db/schema';
import type { Episode } from '../db/schema';
import type { Db } from '../db/types';
import { norm } from '../ingest/match';
import { tmdbEnabled } from '../providers';
import { imageUrl } from './images';
import { tmdbInfo, type TmdbInfo } from './tmdb';
import {
	displayTitle,
	imageKey,
	summaryCols,
	toSummary,
	unwatched,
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

export interface ShowDetail {
	episodes: number;
	lastAirDate: string | null;
	/** Null when no record says: a show known from Wikidata only. */
	ended: boolean | null;
	networks: string[];
	creators: string[];
	seasons: {
		number: number;
		name: string | null;
		airDate: string | null;
		episodeCount: number;
		posterUrl: string | null;
		/** Null when the list is not kept: a very long serial. */
		episodes: Episode[] | null;
	}[];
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
	/** The person behind a name on this page, where a credit of this title says so. */
	personIds: Record<string, string>;
	/** Verified trailers, newest check first, with the channel that published each. */
	trailers: { videoId: string; status: 'official' | 'filmmaker'; channel: string | null }[];
	/** English title artwork; null when there is none (the title is set in type). */
	logoUrl: string | null;
	series: {
		id: string;
		name: string;
		/** Verified members carry an ordinal and come first; unverified ones are listed by year with `ordinal: null`. */
		members: { id: string; title: string; year: number | null; ordinal: number | null }[];
	} | null;
	related: FilmSummary[];
	/** A show's run; null for a film. */
	show: ShowDetail | null;
	canon: { reason: string; sourceUrl: string } | null;
	/** films.src: field -> source and date, for attribution. */
	sources: Record<string, unknown>;
}

const TRAILER_MAX_AGE_DAYS = 30;
const RELATED_LIMIT = 18;
const TRAILERS_SHOWN = 3;

/** A trailer we may play: from a verified channel and checked recently enough. */
export const freshTrailer = () =>
	and(
		inArray(trailers.status, ['official', 'filmmaker']),
		sql`${trailers.validatedAt} >= now() - make_interval(days => ${TRAILER_MAX_AGE_DAYS})`
	);

const SEASON_POSTER = 'https://image.tmdb.org/t/p/w342';

async function showOf(db: Db, id: string): Promise<ShowDetail> {
	const [[d], seasons] = await Promise.all([
		db.select().from(showDetails).where(eq(showDetails.filmId, id)),
		db.select().from(showSeasons).where(eq(showSeasons.filmId, id)).orderBy(asc(showSeasons.number))
	]);
	return {
		episodes: d?.episodes ?? 0,
		lastAirDate: d?.lastAirDate ?? null,
		ended: d?.ended ?? null,
		networks: d?.networks ?? [],
		creators: d?.creators ?? [],
		seasons: seasons.map((s) => ({
			number: s.number,
			name: s.name,
			airDate: s.airDate,
			episodeCount: s.episodeCount,
			posterUrl: s.posterPath && tmdbEnabled() ? SEASON_POSTER + s.posterPath : null,
			episodes: s.episodes
		}))
	};
}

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
			src: films.src,
			logo: imageKey('logo')
		})
		.from(films)
		.where(eq(films.id, String(id)));
	if (!row || (row.tier === 'C' && !o.allowTierC)) return null;

	const [creditRows, trailerRows, [membership], relatedRows, [canonRow], [leadRow], tmdb, show] =
		await Promise.all([
			db
				.select({ id: people.id, name: people.name, role: credits.role })
				.from(credits)
				.innerJoin(people, eq(people.id, credits.personId))
				.where(and(eq(credits.filmId, id), inArray(credits.role, ['director', 'cast', 'writer'])))
				.orderBy(sql`${credits.billing} asc nulls last`, asc(people.name), asc(people.id)),
			db
				.select({
					videoId: trailers.videoId,
					status: trailers.status,
					channel: channels.name
				})
				.from(trailers)
				.leftJoin(channels, eq(channels.channelId, trailers.channelId))
				.where(and(eq(trailers.filmId, id), freshTrailer()))
				.orderBy(desc(trailers.validatedAt), asc(trailers.videoId))
				.limit(TRAILERS_SHOWN),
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
				.where(
					and(
						eq(related.filmId, id),
						visible({ kind: row.kind, ...o }),
						relatedUsable(),
						unwatched(o.hideWatchedBy)
					)
				)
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
			tmdbInfo(db, id),
			row.kind === 'show' ? showOf(db, id) : null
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

	// TMDB's cast list carries names, the credits carry ids: they are joined inside this one title. Namesakes in it stay open.
	const byName = new Map<string, string | null>();
	for (const c of creditRows) {
		const key = norm(c.name);
		byName.set(key, (byName.get(key) ?? c.id) === c.id ? c.id : null);
	}
	const named = [
		...(tmdb?.billed ?? []).map((p) => p.name),
		...(tmdb?.directors ?? []),
		...(show?.creators ?? []),
		...creditRows.map((c) => c.name)
	];
	const personIds = Object.fromEntries(
		named.flatMap((n) => {
			const id = byName.get(norm(n));
			return id ? [[n, id]] : [];
		})
	);

	const { synopsis, runtime, countries, languages, src, logo, ...summary } = row;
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
		personIds,
		trailers: trailerRows.map((t) => ({ ...t, status: t.status as 'official' | 'filmmaker' })),
		// Logos exist only on TMDB's CDN, so the kind passed here is never used for a path of ours.
		logoUrl: imageUrl(shown.id, 'poster', logo),
		series: membership ? { ...membership, members } : null,
		show,
		related: relatedRows.map((r) => toSummary(r)),
		canon: canonRow ?? null,
		sources: (src ?? {}) as Record<string, unknown>
	};
}
