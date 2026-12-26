// TMDB client, DISABLED by default and not called by any page, job or script (docs/PROVIDERS.md: TMDB's terms list
// chatbot and AI use as commercial, so nothing may enable it before a written agreement; docs/LICENSING.md).
// Offline-testable: fetch, sleep and clock are arguments. Identity lookup only: no TMDB text or images are returned.
import { decide, type Decision } from '../ingest/match';

export type TmdbMovie = { id: number; title?: string; release_date?: string };

/** Catalog detail for display only (never sent to a model or embedded: TMDB terms 1.C and 2, docs/PROVIDERS.md). */
export type TmdbDetails = {
	id: number;
	imdb_id?: string | null;
	title?: string;
	release_date?: string;
	overview?: string;
	tagline?: string;
	adult?: boolean;
	original_language?: string;
	genres?: { id: number; name: string }[];
	poster_path?: string | null;
	backdrop_path?: string | null;
	credits?: {
		cast?: { name: string; character?: string }[];
		crew?: { name: string; job?: string }[];
	};
	keywords?: { keywords?: { id: number; name: string }[] };
	recommendations?: { results?: { id: number; title?: string }[] };
	similar?: { results?: { id: number; title?: string }[] };
};

export type TmdbLookup =
	| { kind: 'found'; movie: TmdbMovie }
	| { kind: 'not_found' }
	| { kind: 'rate_limited' }
	| { kind: 'error'; why: string };

/** The token was rejected: nothing else in this run can succeed. */
export class TmdbAuthError extends Error {}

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

/**
 * The single gate. Returns null (so no caller can reach the network) unless the owner set TMDB_ENABLED=true AND
 * a read token. TMDB_READ_TOKEN is TMDB's v4 "API Read Access Token", sent as a header so it never lands in a URL.
 */
export function loadTmdb(env: Record<string, string | undefined>, deps: Deps) {
	const token = env.TMDB_READ_TOKEN?.trim();
	return env.TMDB_ENABLED === 'true' && token ? createTmdb({ ...deps, token }) : null;
}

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

	// shortcut: no retry loop, a 429 or 5xx is reported to the caller; add retries only when a real run needs them.
	async function byImdb(imdb: string): Promise<TmdbLookup> {
		if (!IMDB.test(imdb)) return { kind: 'error', why: 'invalid imdb id' };
		await pace();
		let res: Response;
		try {
			res = await o.fetch(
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
		| { kind: 'found'; movie: TmdbDetails }
		| { kind: 'not_found' | 'rate_limited' }
		| { kind: 'error'; why: string }
	> {
		if (!Number.isInteger(tmdbId) || tmdbId <= 0) return { kind: 'error', why: 'invalid tmdb id' };
		await pace();
		let res: Response;
		try {
			res = await o.fetch(
				`https://api.themoviedb.org/3/movie/${tmdbId}?append_to_response=credits,keywords,recommendations,similar&language=en-US`,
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
	return { byImdb, details };
}

/** FR-C2/C3: /find does not echo an IMDb id, so the query id is no evidence; judge on title and year only. */
export function verifyTmdbMovie(
	film: { imdb: string; title: string; year: number | null },
	movie: TmdbMovie
): Decision {
	const year = Number(movie.release_date?.slice(0, 4));
	return decide({ title: film.title, year: film.year ?? NaN }, [
		{
			id: String(movie.id),
			titles: movie.title ? [movie.title] : [],
			year: Number.isFinite(year) ? year : null
		}
	]);
}
