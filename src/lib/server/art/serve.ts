// The /art/<film>/<kind> handler, free of SvelteKit and the database so every guard is unit-testable.
// The browser only ever talks to us; the provider is contacted on a CDN miss, a few times per day at most (docs/ARTWORK.md).
import type { UsageStore } from '../ai/budget';
import { errorLabel } from '../security';
import { fetchImage } from './fetch';
import { isArtKind, type ArtKind } from './source';

export type ArtLimits = {
	/** Upstream fetches per UTC day, across all visitors. */
	dailyUpstream: number;
	/** Upstream fetches per minute. */
	perMinuteUpstream: number;
	/** Invocations per client address per minute, per server instance (best effort; the CDN absorbs repeats). */
	perIpPerMinute: number;
	/** A 403/429 from the provider keeps the upstream closed until the end of this many minutes' window (at most this long). */
	breakerMinutes: number;
};
export const ART_LIMITS: ArtLimits = {
	dailyUpstream: 1000,
	perMinuteUpstream: 60,
	perIpPerMinute: 300,
	breakerMinutes: 15
};

export type ArtDeps = {
	/** Source URL of a visible film's image, or null (no film, tier C, no image). */
	lookup(filmId: string, kind: ArtKind): Promise<string | null>;
	store: UsageStore;
	fetch: typeof fetch;
	now?: () => Date;
	enabled?: boolean;
	limits?: Partial<ArtLimits>;
};
export type ArtRequest = { id: string; kind: string; hasQuery: boolean; ip: string };

const FILM_ID = /^(Q\d{1,12}|ml:[a-z0-9-]{1,80})$/;
export const CACHE_OK = 'public, max-age=604800, s-maxage=2592000, stale-while-revalidate=86400';
const CACHE_MISSING = 'public, max-age=300, s-maxage=3600';
// Refused or failed: kept just long enough to stop a retry storm, short enough that the image appears once the budget frees.
const CACHE_BACKOFF = 'public, max-age=30, s-maxage=60';

const tagOf = (id: string) => `art,art-${id.replace(/[^\w-]/g, '_')}`;
const none = (cache: string, status = 404) =>
	new Response(null, { status, headers: { 'cache-control': cache } });

export function createArtServer(deps: ArtDeps) {
	const limits = { ...ART_LIMITS, ...deps.limits };
	const now = deps.now ?? (() => new Date());
	const inflight = new Map<string, Promise<Response>>();
	const seen = new Map<string, { n: number; minute: string }>();

	const day = (d: Date) => d.toISOString().slice(0, 10);
	const minute = (d: Date) => d.toISOString().slice(0, 16);
	const bucket = (d: Date) => {
		const m = Math.floor(d.getUTCMinutes() / limits.breakerMinutes) * limits.breakerMinutes;
		return `${d.toISOString().slice(0, 14)}${String(m).padStart(2, '0')}`;
	};

	/** Fixed window per address, kept small: the map is cleared when a new minute starts. */
	function tooMany(ip: string, t: Date) {
		const m = minute(t);
		const cur = seen.get(ip);
		if (!cur || cur.minute !== m) {
			if (seen.size > 5000) seen.clear();
			seen.set(ip, { n: 1, minute: m });
			return false;
		}
		return ++cur.n > limits.perIpPerMinute;
	}

	/** Reserve one upstream fetch against the day and minute caps; roll back on refusal. */
	async function reserve(t: Date) {
		const d = await deps.store.increment('art-up', day(t), 1);
		if (d > limits.dailyUpstream) {
			await deps.store.increment('art-up', day(t), -1);
			return false;
		}
		const m = await deps.store.increment('art-rate', minute(t), 1);
		if (m > limits.perMinuteUpstream) {
			await deps.store.increment('art-up', day(t), -1);
			await deps.store.increment('art-rate', minute(t), -1);
			return false;
		}
		return true;
	}

	async function upstream(id: string, kind: ArtKind, url: string): Promise<Response> {
		const t = now();
		if ((await deps.store.get('art-breaker', bucket(t))) > 0) return none(CACHE_BACKOFF);
		if (!(await reserve(t))) return none(CACHE_BACKOFF);
		const img = await fetchImage(url, { fetch: deps.fetch });
		if (!img.ok) {
			await deps.store.increment('art-fail', day(t), 1);
			// 401/403/429 means the provider refuses us: stop calling it for a while instead of retrying per visitor.
			if (img.status === 401 || img.status === 403 || img.status === 429) {
				await deps.store.increment('art-breaker', bucket(t), 1);
			}
			return none(CACHE_BACKOFF);
		}
		return new Response(img.bytes as BodyInit, {
			status: 200,
			headers: {
				'content-type': img.type,
				'content-length': String(img.bytes.byteLength),
				'cache-control': CACHE_OK,
				'vercel-cache-tag': tagOf(id),
				'cross-origin-resource-policy': 'same-origin'
			}
		});
	}

	return async function serve(req: ArtRequest): Promise<Response> {
		if (deps.enabled === false) return none(CACHE_BACKOFF);
		// Cheap shape checks first: nothing below runs for junk, and junk URLs are cached as misses.
		if (req.hasQuery || !FILM_ID.test(req.id) || !isArtKind(req.kind)) return none(CACHE_MISSING);
		const kind = req.kind;
		if (tooMany(req.ip, now())) return none('no-store', 429);

		let url: string | null;
		try {
			url = await deps.lookup(req.id, kind);
		} catch (e) {
			// A database outage shows placeholders for a minute; it must not become a 500 per poster.
			console.error('art lookup', errorLabel(e));
			return none(CACHE_BACKOFF);
		}
		if (!url) return none(CACHE_MISSING);

		// Concurrent misses for one image share a single upstream fetch.
		const key = `${req.id}/${kind}`;
		let pending = inflight.get(key);
		if (!pending) {
			pending = upstream(req.id, kind, url).finally(() => inflight.delete(key));
			inflight.set(key, pending);
		}
		return (await pending).clone();
	};
}
