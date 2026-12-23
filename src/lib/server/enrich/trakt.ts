// Trakt client for CP-04. Used for ids, artwork and the trailer/certification pointers only: Trakt text never feeds
// synopsis or AI prompts (docs/LICENSING.md). Offline-testable: fetch, sleep and clock are arguments.
import { decide, type Decision } from '../ingest/match';

export type TraktMovie = {
	title?: string;
	year?: number | null;
	ids?: { trakt?: number; imdb?: string };
	images?: { poster?: string[]; fanart?: string[] };
	trailer?: string | null;
	certification?: string | null;
};

export type TraktLookup =
	| { kind: 'found'; movie: TraktMovie }
	| { kind: 'not_found' }
	| { kind: 'rate_limited' }
	| { kind: 'error'; why: string };

/** The key was rejected: nothing else in this run can succeed. */
export class TraktAuthError extends Error {}

const IMDB = /^tt\d{5,10}$/;
const MAX_RETRY_AFTER_MS = 60_000;

export function createTrakt(o: {
	key: string;
	fetch: typeof fetch;
	sleep: (ms: number) => Promise<void>;
	now: () => number;
	/** Trakt allows 500 GET per 5 minutes; 650 ms keeps a run near 460. */
	gapMs?: number;
	retries?: number;
}) {
	const gap = o.gapMs ?? 650;
	const retries = o.retries ?? 2;
	let last = -Infinity;
	// Each caller reserves the next slot before sleeping, so concurrent callers still keep the gap.
	const pace = async () => {
		const slot = Math.max(o.now(), last + gap);
		const wait = slot - o.now();
		last = slot;
		if (wait > 0) await o.sleep(wait);
	};

	async function byImdb(imdb: string): Promise<TraktLookup> {
		if (!IMDB.test(imdb)) return { kind: 'error', why: 'invalid imdb id' };
		const url = `https://api.trakt.tv/search/imdb/${imdb}?type=movie&extended=full`;
		let limited = false;
		let why = '';
		for (let attempt = 0; attempt <= retries; attempt++) {
			await pace();
			let res: Response;
			try {
				res = await o.fetch(url, {
					headers: {
						'Content-Type': 'application/json',
						'trakt-api-version': '2',
						'trakt-api-key': o.key
					}
				});
			} catch (e) {
				why = `network: ${(e as Error).name}`;
				limited = false;
				await o.sleep(1000 * 2 ** attempt);
				continue;
			}
			if (res.status === 401 || res.status === 403) throw new TraktAuthError(`HTTP ${res.status}`);
			if (res.status === 404) return { kind: 'not_found' };
			if (res.status === 429) {
				limited = true;
				const ra = Number(res.headers.get('retry-after'));
				await o.sleep(
					Math.min(Number.isFinite(ra) && ra > 0 ? ra * 1000 : 5000, MAX_RETRY_AFTER_MS)
				);
				continue;
			}
			if (res.status >= 500) {
				limited = false;
				why = `HTTP ${res.status}`;
				await o.sleep(1000 * 2 ** attempt);
				continue;
			}
			if (!res.ok) return { kind: 'error', why: `HTTP ${res.status}` };
			let body: unknown;
			try {
				body = await res.json();
			} catch {
				return { kind: 'error', why: 'malformed JSON' };
			}
			if (!Array.isArray(body)) return { kind: 'error', why: 'unexpected response shape' };
			const movie = (body[0] as { movie?: TraktMovie } | undefined)?.movie;
			return movie && typeof movie === 'object' ? { kind: 'found', movie } : { kind: 'not_found' };
		}
		return limited ? { kind: 'rate_limited' } : { kind: 'error', why: why || 'retries exhausted' };
	}
	return { byImdb };
}

/** FR-C2/C3 through match.ts: an IMDb or Trakt id must agree; a conflicting id is review, never an attach. */
export function verifyTraktMovie(
	film: { imdb: string; title: string; year: number | null; traktId?: number | null },
	movie: TraktMovie
): Decision {
	const trakt = movie.ids?.trakt != null ? String(movie.ids.trakt) : undefined;
	return decide(
		{
			title: film.title,
			year: film.year ?? NaN,
			imdb: film.imdb,
			trakt: film.traktId != null ? String(film.traktId) : undefined
		},
		[
			{
				id: trakt ?? '',
				titles: movie.title ? [movie.title] : [],
				year: movie.year ?? null,
				imdb: movie.ids?.imdb,
				trakt
			}
		]
	);
}

/** First image of a kind, as an https URL on trakt.tv only (the host is untrusted upstream data). */
export function pickImageUrl(movie: TraktMovie, kind: 'poster' | 'backdrop'): string | null {
	const raw = (kind === 'poster' ? movie.images?.poster : movie.images?.fanart)?.[0];
	if (typeof raw !== 'string' || !raw) return null;
	try {
		const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
		return u.protocol === 'https:' && /(^|\.)trakt\.tv$/.test(u.hostname) ? u.href : null;
	} catch {
		return null;
	}
}
