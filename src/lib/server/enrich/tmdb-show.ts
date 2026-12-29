// TMDB's record of a television show, turned into the film-shaped record the rest of the import code stores (tmdb-discover.ts,
// tmdb-run.ts), plus what only a show has. Pure: the request itself is in tmdb.ts.
import { eq, sql } from 'drizzle-orm';
import * as s from '../db/schema';
import type { Db } from '../db/types';
import { isUnrated, koreanCert, worstCert } from '../policy/tier';
import type { TmdbDetails, TmdbImages, TmdbListItem } from './tmdb';

export type TmdbSeason = {
	season_number: number;
	name?: string;
	air_date?: string | null;
	episode_count?: number;
	poster_path?: string | null;
	episodes?: {
		episode_number: number;
		name?: string;
		air_date?: string | null;
		runtime?: number | null;
	}[];
};
export type TmdbShow = Omit<
	TmdbDetails,
	| 'title'
	| 'original_title'
	| 'release_date'
	| 'runtime'
	| 'keywords'
	| 'credits'
	| 'release_dates'
	| 'imdb_id'
	| 'belongs_to_collection'
	| 'images'
> & {
	name?: string;
	original_name?: string;
	first_air_date?: string;
	last_air_date?: string | null;
	type?: string;
	number_of_seasons?: number;
	number_of_episodes?: number;
	episode_run_time?: number[];
	origin_country?: string[];
	networks?: { id: number; name: string }[];
	created_by?: { id: number; name: string }[];
	seasons?: TmdbSeason[];
	images?: TmdbImages;
	keywords?: { results?: { id: number; name: string }[] };
	content_ratings?: { results?: { iso_3166_1: string; rating?: string }[] };
	aggregate_credits?: {
		cast?: {
			id?: number;
			name: string;
			roles?: { character?: string }[];
			profile_path?: string | null;
		}[];
	};
	videos?: {
		results?: {
			key?: string;
			site?: string;
			type?: string;
			official?: boolean;
			published_at?: string;
		}[];
	};
};

/** A show list row carries a name and a first air date where a film row has a title and a release date. */
export const listItem = (r: TmdbListItem & { name?: string; first_air_date?: string }) => ({
	...r,
	title: r.title ?? r.name,
	release_date: r.release_date ?? r.first_air_date
});

// TMDB has fewer genres for television, and joins some. Joined ones are split, by keyword where only one half may be true;
// genres it lacks for shows (Horror, Romance, Thriller, History, Music) are taken from its keywords for the show.
const SCI_FI =
	/\b(science fiction|sci-?fi|space|alien|robots?|android|cyberpunk|dystopia\w*|post-apocalyptic\w*|time travel|futur\w+|artificial intelligence|superhero|parallel (world|universe)|virtual reality|mecha|genetic\w*|star wars)\b/i;
const FANTASY =
	/\b(fantasy|magic\w*|dragons?|sorcer\w*|witch\w*|wizards?|mytholog\w*|supernatural|vampires?|werewol\w*|demons?|ghosts?|gods?|isekai|monsters?|fairy|curse)\b/i;
const FROM_KEYWORDS: [string, RegExp][] = [
	['Horror', /\bhorror\b/i],
	['Romance', /\b(romance|romantic|romcom|love triangle|love story|falling in love)\b/i],
	['Thriller', /\b(thriller|suspense\w*)\b/i],
	['History', /\b(period drama|historical( drama| fiction)?|based on true (story|events))\b/i],
	['Music', /\b(musical|idol|k-pop)\b/i]
];
export function showGenres(names: string[], keywords: string[]): string[] {
	const tagged = (re: RegExp) => keywords.some((k) => re.test(k));
	const out = names.flatMap((n) => {
		if (n === 'Action & Adventure') return ['Action', 'Adventure'];
		if (n === 'War & Politics') return tagged(/\bwar\b|world war/i) ? ['War'] : [];
		if (n === 'Kids') return ['Family'];
		if (n !== 'Sci-Fi & Fantasy') return [n];
		const halves = [
			...(tagged(SCI_FI) ? ['Science Fiction'] : []),
			...(tagged(FANTASY) ? ['Fantasy'] : [])
		];
		return halves.length ? halves : ['Science Fiction', 'Fantasy'];
	});
	return [...new Set([...out, ...FROM_KEYWORDS.filter(([, re]) => tagged(re)).map(([g]) => g)])];
}

/** The stricter of the US rating and the Philippine one (MTRCB), so neither hides the other. Without either, the Korean one. */
export function showCertification(d: TmdbShow): string | null {
	const of = (c: string) =>
		(d.content_ratings?.results ?? []).find((r) => r.iso_3166_1 === c && r.rating?.trim())?.rating;
	const cert = worstCert([of('US') ?? null, of('PH') ?? null]);
	return isUnrated(cert) ? (koreanCert(of('KR')) ?? cert) : cert;
}

const median = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? null;
const day = (v: string | null | undefined) => (/^\d{4}-\d\d-\d\d$/.test(v ?? '') ? v! : null);
/** Past this a list is a scroll, not information (a daily serial): the season keeps its count only. */
export const MAX_EPISODES_KEPT = 200;
const TRAILERS_KEPT = 3;

export interface ShowParts {
	details: Omit<typeof s.showDetails.$inferInsert, 'filmId'>;
	seasons: Omit<typeof s.showSeasons.$inferInsert, 'filmId'>[];
	/** YouTube ids TMDB lists as the show's trailers. Unverified until the trailer job has checked their channel. */
	videos: string[];
	creators: { id: number; name: string }[];
	networks: string[];
}

export function showParts(d: TmdbShow): ShowParts {
	const seasons = (d.seasons ?? [])
		.filter((x) => x.season_number > 0)
		.map((x) => {
			const list = (x.episodes ?? []).map((e) => ({
				n: e.episode_number,
				name: e.name?.trim() || null,
				date: day(e.air_date),
				min: e.runtime || null
			}));
			return {
				number: x.season_number,
				name: x.name?.trim() || null,
				airDate: day(x.air_date),
				episodeCount: x.episode_count ?? list.length,
				posterPath: /^\/[\w-]+\.(jpg|png)$/.test(x.poster_path ?? '') ? x.poster_path! : null,
				episodes: list.length && list.length <= MAX_EPISODES_KEPT ? list : null
			};
		});
	const names = (xs: { name: string }[] | undefined) =>
		[...new Set((xs ?? []).map((x) => x.name?.trim()).filter(Boolean))].slice(0, 4);
	return {
		details: {
			seasons: d.number_of_seasons ?? seasons.length,
			episodes: d.number_of_episodes ?? 0,
			lastAirDate: day(d.last_air_date),
			mini: d.type === 'Miniseries',
			ended: d.status === 'Ended' || d.status === 'Canceled',
			networks: names(d.networks),
			creators: names(d.created_by)
		},
		seasons,
		videos: (d.videos?.results ?? [])
			.filter(
				(v) => v.site === 'YouTube' && v.type === 'Trailer' && /^[\w-]{11}$/.test(v.key ?? '')
			)
			.sort(
				(a, b) =>
					Number(b.official ?? false) - Number(a.official ?? false) ||
					(a.published_at ?? '').localeCompare(b.published_at ?? '')
			)
			.slice(0, TRAILERS_KEPT)
			.map((v) => v.key!),
		creators: (d.created_by ?? []).filter((c) => c.id && c.name?.trim()),
		networks: names(d.networks)
	};
}

/** The show as a film-shaped record. `runtime` is the usual episode length and `release_date` the first air date. */
export function asDetails(d: TmdbShow): TmdbDetails {
	const keywords = (d.keywords?.results ?? []).map((k) => k.name);
	const minutes = (d.seasons ?? [])
		.filter((x) => x.season_number > 0)
		.flatMap((x) => (x.episodes ?? []).flatMap((e) => (e.runtime ? [e.runtime] : [])));
	const cert = showCertification(d);
	return {
		id: d.id,
		images: d.images,
		title: d.name,
		original_title: d.original_name,
		release_date: d.first_air_date,
		overview: d.overview,
		tagline: d.tagline,
		adult: d.adult,
		original_language: d.original_language,
		runtime: median(minutes) ?? median(d.episode_run_time ?? []),
		status: d.status,
		vote_average: d.vote_average,
		vote_count: d.vote_count,
		popularity: d.popularity,
		genres: showGenres(
			(d.genres ?? []).map((g) => g.name),
			keywords
		).map((name) => ({ id: 0, name })),
		production_companies: d.production_companies,
		production_countries: (d.origin_country ?? []).map((c) => ({ iso_3166_1: c, name: c })),
		spoken_languages: d.spoken_languages,
		poster_path: d.poster_path,
		backdrop_path: d.backdrop_path,
		credits: {
			cast: (d.aggregate_credits?.cast ?? []).map((c) => ({
				id: c.id,
				name: c.name,
				character: c.roles?.[0]?.character,
				profile_path: c.profile_path
			}))
		},
		release_dates: cert
			? { results: [{ iso_3166_1: 'US', release_dates: [{ certification: cert, type: 3 }] }] }
			: undefined,
		external_ids: d.external_ids,
		keywords: { keywords: d.keywords?.results },
		recommendations: d.recommendations,
		similar: d.similar
	};
}

/** Replaces what is stored about a show's run. Trailers already checked keep their status; new ones wait to be checked. */
export async function saveShowParts(db: Db, filmId: string, p: ShowParts) {
	await db
		.insert(s.showDetails)
		.values({ filmId, ...p.details })
		.onConflictDoUpdate({ target: s.showDetails.filmId, set: p.details });
	await db.delete(s.showSeasons).where(eq(s.showSeasons.filmId, filmId));
	if (p.seasons.length)
		await db.insert(s.showSeasons).values(p.seasons.map((x) => ({ filmId, ...x })));
	if (p.videos.length)
		await db
			.insert(s.trailers)
			.values(p.videos.map((videoId) => ({ filmId, videoId, origin: 'tmdb' as const })))
			.onConflictDoNothing();
}

/**
 * Shows to read again: a running one gains episodes every week, a finished one hardly changes. Records past 90 days come before
 * popular ones, because TMDB's terms cap any copy at six months.
 */
export async function showsDue(db: Db, now: Date, limit: number) {
	const at = now.toISOString();
	const res = await db.execute(sql`
		select f.id, f.tmdb_tv_id as tv from films f join film_tmdb t on t.film_id = f.id join show_details d on d.film_id = f.id
		where f.kind = 'show' and f.tier <> 'C'
			and t.fetched_at < ${at}::timestamptz - (case when d.ended then interval '90 days' else interval '7 days' end)
		order by t.fetched_at < ${at}::timestamptz - interval '90 days' desc, t.popularity desc nulls last limit ${limit}`);
	return (res as { rows: { id: string; tv: number }[] }).rows;
}
