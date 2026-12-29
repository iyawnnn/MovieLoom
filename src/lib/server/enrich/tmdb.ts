// TMDB client. Only ingest jobs use it, with TMDB_READ_TOKEN (TMDB's v4 token, sent as a header, never in a URL); request-path code
// never imports it (a test enforces this). TMDB has NOT granted permission for this use: docs/PROVIDERS.md, docs/LICENSING.md.
// Offline-testable: fetch, sleep and clock are arguments.

import { asDetails, listItem, showParts, type ShowParts, type TmdbShow } from './tmdb-show';

export type TmdbMovie = { id: number; title?: string; release_date?: string };

/** One row of a TMDB list or discover page (trending, now playing, upcoming, top rated, discover). */
export type TmdbListItem = {
	id: number;
	title?: string;
	release_date?: string;
	adult?: boolean;
	vote_average?: number;
	vote_count?: number;
	popularity?: number;
};

/** Catalog detail kept in film_tmdb (owner-accepted licensing risk, docs/PROVIDERS.md). */
/** One entry of a film's image list. `iso_639_1` is null for artwork without words on it. */
export type TmdbImage = {
	file_path: string;
	iso_639_1: string | null;
	width?: number;
	vote_average?: number;
	vote_count?: number;
};
export type TmdbImages = { posters?: TmdbImage[]; backdrops?: TmdbImage[]; logos?: TmdbImage[] };

export type TmdbDetails = {
	images?: TmdbImages;
	id: number;
	imdb_id?: string | null;
	title?: string;
	release_date?: string;
	overview?: string;
	tagline?: string;
	adult?: boolean;
	original_title?: string;
	original_language?: string;
	runtime?: number | null;
	status?: string;
	vote_average?: number;
	vote_count?: number;
	popularity?: number;
	genres?: { id: number; name: string }[];
	production_companies?: { name: string }[];
	production_countries?: { iso_3166_1: string; name: string }[];
	spoken_languages?: { iso_639_1: string; english_name: string }[];
	poster_path?: string | null;
	backdrop_path?: string | null;
	belongs_to_collection?: { id: number; name?: string } | null;
	credits?: {
		cast?: { id?: number; name: string; character?: string; profile_path?: string | null }[];
		crew?: { id?: number; name: string; job?: string }[];
	};
	release_dates?: {
		results?: { iso_3166_1: string; release_dates?: { certification?: string; type?: number }[] }[];
	};
	external_ids?: { imdb_id?: string | null; wikidata_id?: string | null };
	keywords?: { keywords?: { id: number; name: string }[] };
	recommendations?: { results?: { id: number; title?: string }[] };
	similar?: { results?: { id: number; title?: string }[] };
};

/** A movie collection and its parts (`/collection/{id}`). */
export type TmdbCollection = {
	id: number;
	name?: string;
	overview?: string;
	poster_path?: string | null;
	backdrop_path?: string | null;
	parts?: TmdbListItem[];
};

export type TmdbLookup =
	| { kind: 'found'; movie: TmdbMovie }
	| { kind: 'not_found' }
	| { kind: 'rate_limited' }
	| { kind: 'error'; why: string };

/** The token was rejected: nothing else in this run can succeed. */
export class TmdbAuthError extends Error {}

/** Forty seasons is every drama ever made; a daily programme numbered by year has more, and nobody reads that list. */
const MAX_SEASONS_READ = 40;

const IMDB = /^tt\d{5,10}$/;

/** TMDB terms 1.C: no caching "for longer than 6 months". Any stored TMDB field must be refetched or deleted before this. */
export const TMDB_MAX_CACHE_DAYS = 150;

type Deps = {
	fetch: typeof fetch;
	sleep: (ms: number) => Promise<void>;
	now: () => number;
	/** TMDB allows about 50 requests a second; 250 ms stays far under it for a bounded enrichment run. */
	gapMs?: number;
};

export function createTmdb(o: Deps & { token: string }) {
	const gap = o.gapMs ?? 250;
	let last = -Infinity;
	// Each caller reserves the next slot before sleeping, so concurrent callers still keep the gap.
	const pace = async () => {
		const slot = Math.max(o.now(), last + gap);
		const wait = slot - o.now();
		last = slot;
		if (wait > 0) await o.sleep(wait);
	};

	// Two more tries for a rate limit, a server error or a dropped connection. After three requests in a row that failed every
	// try, TMDB is down: the rest of the run asks once each, so an outage costs minutes and not hours.
	let down = 0;
	const send = async (url: string, init: RequestInit): Promise<Response> => {
		for (let tries = down < 3 ? 2 : 0, wait = 2_000; ; tries--, wait *= 4) {
			const res = await o.fetch(url, init).catch((e: Error) => e);
			const failed = res instanceof Error || res.status === 429 || res.status >= 500;
			if (!failed) down = 0;
			else if (tries > 0) {
				const asked = res instanceof Error ? NaN : Number(res.headers.get('retry-after') ?? NaN);
				await o.sleep(Math.min(asked > 0 ? asked * 1000 : wait, 30_000));
				await pace();
				continue;
			} else down++;
			if (res instanceof Error) throw res;
			return res;
		}
	};

	async function byImdb(imdb: string): Promise<TmdbLookup> {
		if (!IMDB.test(imdb)) return { kind: 'error', why: 'invalid imdb id' };
		await pace();
		let res: Response;
		try {
			res = await send(
				`https://api.themoviedb.org/3/find/${imdb}?external_source=imdb_id&language=en-US`,
				{ headers: { accept: 'application/json', authorization: `Bearer ${o.token}` } }
			);
		} catch (e) {
			return { kind: 'error', why: `network: ${(e as Error).name}` };
		}
		if (res.status === 401 || res.status === 403) throw new TmdbAuthError(`HTTP ${res.status}`);
		if (res.status === 429) return { kind: 'rate_limited' };
		if (!res.ok) return { kind: 'error', why: `HTTP ${res.status}` };
		let body: { movie_results?: unknown } | null;
		try {
			body = (await res.json()) as typeof body;
		} catch {
			return { kind: 'error', why: 'malformed JSON' };
		}
		if (!Array.isArray(body?.movie_results))
			return { kind: 'error', why: 'unexpected response shape' };
		const movie = body.movie_results[0] as TmdbMovie | undefined;
		return movie && typeof movie.id === 'number' ? { kind: 'found', movie } : { kind: 'not_found' };
	}
	/** One call for details, credits, keywords, recommendations and similar (append_to_response) keeps the request count low. */
	async function details(
		tmdbId: number
	): Promise<
		| { kind: 'found'; movie: TmdbDetails; show?: undefined }
		| { kind: 'not_found' | 'rate_limited' }
		| { kind: 'error'; why: string }
	> {
		if (!Number.isInteger(tmdbId) || tmdbId <= 0) return { kind: 'error', why: 'invalid tmdb id' };
		await pace();
		let res: Response;
		try {
			res = await send(
				`https://api.themoviedb.org/3/movie/${tmdbId}?append_to_response=credits,keywords,recommendations,similar,release_dates,external_ids,images&include_image_language=en,null&language=en-US`,
				{ headers: { accept: 'application/json', authorization: `Bearer ${o.token}` } }
			);
		} catch (e) {
			return { kind: 'error', why: `network: ${(e as Error).name}` };
		}
		if (res.status === 401 || res.status === 403) throw new TmdbAuthError(`HTTP ${res.status}`);
		if (res.status === 404) return { kind: 'not_found' };
		if (res.status === 429) return { kind: 'rate_limited' };
		if (!res.ok) return { kind: 'error', why: `HTTP ${res.status}` };
		let body: TmdbDetails | null;
		try {
			body = (await res.json()) as TmdbDetails | null;
		} catch {
			return { kind: 'error', why: 'malformed JSON' };
		}
		return body && body.id === tmdbId
			? { kind: 'found', movie: body }
			: { kind: 'error', why: 'unexpected response shape' };
	}
	/** Every English or wordless image of one film (the artwork-only pass of a film whose record is already held). */
	async function images(
		tmdbId: number
	): Promise<
		| { kind: 'found'; images: TmdbImages }
		| { kind: 'not_found' | 'rate_limited' }
		| { kind: 'error'; why: string }
	> {
		if (!Number.isInteger(tmdbId) || tmdbId <= 0) return { kind: 'error', why: 'invalid tmdb id' };
		await pace();
		try {
			const res = await send(
				`https://api.themoviedb.org/3/movie/${tmdbId}/images?include_image_language=en,null`,
				{ headers: { accept: 'application/json', authorization: `Bearer ${o.token}` } }
			);
			if (res.status === 401 || res.status === 403) throw new TmdbAuthError(`HTTP ${res.status}`);
			if (res.status === 404) return { kind: 'not_found' };
			if (res.status === 429) return { kind: 'rate_limited' };
			if (!res.ok) return { kind: 'error', why: `HTTP ${res.status}` };
			const body = (await res.json()) as (TmdbImages & { id?: number }) | null;
			return body?.id === tmdbId
				? { kind: 'found', images: body }
				: { kind: 'error', why: 'unexpected response shape' };
		} catch (e) {
			if (e instanceof TmdbAuthError) throw e;
			return { kind: 'error', why: `network: ${(e as Error).name}` };
		}
	}
	/** One collection with its films, in English. */
	async function collection(
		id: number
	): Promise<
		| { kind: 'found'; collection: TmdbCollection }
		| { kind: 'not_found' | 'rate_limited' }
		| { kind: 'error'; why: string }
	> {
		if (!Number.isInteger(id) || id <= 0) return { kind: 'error', why: 'invalid collection id' };
		await pace();
		try {
			const res = await send(`https://api.themoviedb.org/3/collection/${id}?language=en-US`, {
				headers: { accept: 'application/json', authorization: `Bearer ${o.token}` }
			});
			if (res.status === 401 || res.status === 403) throw new TmdbAuthError(`HTTP ${res.status}`);
			if (res.status === 404) return { kind: 'not_found' };
			if (res.status === 429) return { kind: 'rate_limited' };
			if (!res.ok) return { kind: 'error', why: `HTTP ${res.status}` };
			const body = (await res.json()) as TmdbCollection | null;
			return body?.id === id && Array.isArray(body.parts)
				? { kind: 'found', collection: body }
				: { kind: 'error', why: 'unexpected response shape' };
		} catch (e) {
			if (e instanceof TmdbAuthError) throw e;
			return { kind: 'error', why: `network: ${(e as Error).name}` };
		}
	}
	/**
	 * One page of a TMDB list or discover query, e.g. list('trending/movie/week') or list('discover/movie', {...}).
	 * Region and language are fixed here so every caller reads the same English/US view.
	 */
	async function list(
		path: string,
		params: Record<string, string | number> = {},
		page = 1
	): Promise<
		| { kind: 'found'; results: TmdbListItem[]; totalPages: number }
		| { kind: 'rate_limited' }
		| { kind: 'error'; why: string }
	> {
		if (!/^[a-z0-9_/]+$/.test(path)) return { kind: 'error', why: 'invalid path' };
		await pace();
		const q = new URLSearchParams({ language: 'en-US', region: 'US', page: String(page) });
		for (const [k, v] of Object.entries(params)) q.set(k, String(v));
		let res: Response;
		try {
			res = await send(`https://api.themoviedb.org/3/${path}?${q}`, {
				headers: { accept: 'application/json', authorization: `Bearer ${o.token}` }
			});
		} catch (e) {
			return { kind: 'error', why: `network: ${(e as Error).name}` };
		}
		if (res.status === 401 || res.status === 403) throw new TmdbAuthError(`HTTP ${res.status}`);
		if (res.status === 429) return { kind: 'rate_limited' };
		if (!res.ok) return { kind: 'error', why: `HTTP ${res.status}` };
		let body: { results?: unknown; total_pages?: number } | null;
		try {
			body = (await res.json()) as typeof body;
		} catch {
			return { kind: 'error', why: 'malformed JSON' };
		}
		if (!Array.isArray(body?.results)) return { kind: 'error', why: 'unexpected response shape' };
		const results = (body.results as TmdbListItem[])
			.filter((r) => r && Number.isInteger(r.id) && r.id > 0)
			.map(listItem);
		return { kind: 'found', results, totalPages: Number(body.total_pages) || 1 };
	}
	/** TMDB keyword ids whose name equals `name` (case-insensitive): categories name evidence, ids are looked up here. */
	async function keywordIds(name: string): Promise<number[]> {
		await pace();
		let res: Response;
		try {
			res = await send(
				`https://api.themoviedb.org/3/search/keyword?query=${encodeURIComponent(name)}`,
				{ headers: { accept: 'application/json', authorization: `Bearer ${o.token}` } }
			);
		} catch {
			return [];
		}
		if (res.status === 401 || res.status === 403) throw new TmdbAuthError(`HTTP ${res.status}`);
		if (!res.ok) return [];
		const body = (await res.json().catch(() => null)) as {
			results?: { id: number; name: string }[];
		} | null;
		return (body?.results ?? [])
			.filter((k) => k.name?.toLowerCase() === name.toLowerCase())
			.map((k) => k.id);
	}
	async function get<T>(
		path: string,
		q: Record<string, string>
	): Promise<{ kind: 'found'; body: T } | Exclude<TmdbLookup, { kind: 'found' }>> {
		await pace();
		try {
			const res = await send(
				`https://api.themoviedb.org/3/${path}?${new URLSearchParams({ language: 'en-US', ...q })}`,
				{ headers: { accept: 'application/json', authorization: `Bearer ${o.token}` } }
			);
			if (res.status === 401 || res.status === 403) throw new TmdbAuthError(`HTTP ${res.status}`);
			if (res.status === 404) return { kind: 'not_found' };
			if (res.status === 429) return { kind: 'rate_limited' };
			if (!res.ok) return { kind: 'error', why: `HTTP ${res.status}` };
			const body = (await res.json()) as T | null;
			return body ? { kind: 'found', body } : { kind: 'error', why: 'unexpected response shape' };
		} catch (e) {
			if (e instanceof TmdbAuthError) throw e;
			return { kind: 'error', why: `network: ${(e as Error).name}` };
		}
	}
	/** A show with its episode lists, in the shape `details` gives a film. One request, and one more per 20 seasons past the twelfth. */
	async function show(
		id: number
	): Promise<
		| { kind: 'found'; movie: TmdbDetails; show: ShowParts }
		| { kind: 'not_found' | 'rate_limited' }
		| { kind: 'error'; why: string }
	> {
		if (!Number.isInteger(id) || id <= 0) return { kind: 'error', why: 'invalid tmdb id' };
		const season = (from: number, to: number) =>
			Array.from({ length: to - from + 1 }, (_, i) => `season/${from + i}`).join(',');
		type Body = TmdbShow & Record<string, unknown>;
		const r = await get<Body>(`tv/${id}`, {
			append_to_response: `aggregate_credits,keywords,recommendations,similar,content_ratings,external_ids,images,videos,${season(1, 12)}`,
			include_image_language: 'en,null'
		});
		if (r.kind !== 'found') return r;
		const d = r.body;
		if (d.id !== id) return { kind: 'error', why: 'unexpected response shape' };
		const last = Math.min(
			Math.max(0, ...(d.seasons ?? []).map((x) => x.season_number).filter((n) => n < 1000)),
			MAX_SEASONS_READ
		);
		for (let from = 13; from <= last; from += 20) {
			const more = await get<Record<string, unknown>>(`tv/${id}`, {
				append_to_response: season(from, Math.min(from + 19, last))
			});
			if (more.kind !== 'found') return more;
			Object.assign(d, more.body);
		}
		const seasons = (d.seasons ?? []).map((x) => ({
			...x,
			episodes: (d[`season/${x.season_number}`] as typeof x | undefined)?.episodes
		}));
		const full = { ...d, seasons };
		return { kind: 'found', movie: asDetails(full), show: showParts(full) };
	}
	/** The TMDB show a Wikidata id names, when TMDB links exactly one. */
	async function showByWikidata(qid: string): Promise<number | null> {
		if (!/^Q\d+$/.test(qid)) return null;
		const r = await get<{ tv_results?: { id: number }[] }>(`find/${qid}`, {
			external_source: 'wikidata_id'
		});
		const hits = r.kind === 'found' ? (r.body.tv_results ?? []) : [];
		return hits.length === 1 ? hits[0].id : null;
	}
	return { byImdb, details, images, collection, list, keywordIds, show, showByWikidata };
}
