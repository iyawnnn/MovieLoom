// The /art/<film>/<kind> handler, free of SvelteKit and the database so every guard is unit-testable.
// The browser only ever talks to us; the provider is contacted on a CDN miss, a few times per day at most (docs/ARTWORK.md).
import type { UsageStore } from '../ai/budget';
import { errorLabel } from '../security';
import { fetchImage } from './fetch';
import { artPath, isArtKind, type ArtKind } from './source';

export type ArtLimits = {
	/** Upstream fetches per UTC day, across all visitors. */
	dailyUpstream: number;
	/** Upstream fetches per minute. */
	perMinuteUpstream: number;
	/** Upstream fetches one client address may cause per UTC day: one visitor cannot spend the shared budget. */
	perIpDailyUpstream: number;
	/** Invocations per client address per minute, per server instance (best effort; the CDN absorbs repeats). */
	perIpPerMinute: number;
	/** A 403/429 from the provider keeps the upstream closed until the end of this many minutes' window (at most this long). */
	breakerMinutes: number;
};
export const ART_LIMITS: ArtLimits = {
	dailyUpstream: 1000,
	perMinuteUpstream: 60,
	perIpDailyUpstream: 200,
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
/** `ip` is an opaque per-client key (the route passes a keyed hash, never the raw address). `pathname` is the raw, still percent-encoded path. */
export type ArtRequest = {
	id: string;
	kind: string;
	pathname: string;
	hasQuery: boolean;
	ip: string;
};

const FILM_ID = /^((?:Q|T|TV)\d{1,12}|ml:[a-z0-9-]{1,80})$/; // T, TV: a film or show only TMDB lists
export const CACHE_OK = 'public, max-age=604800, s-maxage=2592000, stale-while-revalidate=86400';
const CACHE_MISSING = 'public, max-age=300, s-maxage=3600';
// Refused or failed: kept just long enough to stop a retry storm, short enough that the image appears once the budget frees.
const CACHE_BACKOFF = 'public, max-age=30, s-maxage=60';
// Over the per-minute upstream cap: a burst of cold images (one busy page) must not leave placeholders cached for a minute.
// Nothing is stored, the answer says when to try again, and the page asks again (Poster.svelte).

const tagOf = (id: string) => `art,art-${id.replace(/[^\w-]/g, '_')}`;
const none = (cache: string, status = 404) =>
	new Response(null, { status, headers: { 'cache-control': cache } });

/**
 * What one upstream attempt produced. A refusal that is about the caller alone ('client') must never be cached
 * under the shared URL or handed to someone else who joined the same in-flight fetch.
 */
type Outcome = { res: Response } | { refused: 'client' };

export function createArtServer(deps: ArtDeps) {
	const limits = { ...ART_LIMITS, ...deps.limits };
	const now = deps.now ?? (() => new Date());
	const inflight = new Map<string, Promise<Outcome>>();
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

	/**
	 * Reserve one upstream fetch against the per-client, day and minute caps; roll back everything taken on refusal.
	 * 'client' means this client is over its own share, 'global' that the shared budget is spent.
	 */
	async function reserve(t: Date, ip: string): Promise<'ok' | 'client' | 'global' | 'busy'> {
		const taken: Array<[string, string]> = [];
		const take = async (scope: string, key: string, max: number) => {
			const v = await deps.store.increment(scope, key, 1);
			taken.push([scope, key]);
			return v <= max;
		};
		let verdict: 'ok' | 'client' | 'global' | 'busy' = 'ok';
		if (!(await take(`art-ip:${ip}`, day(t), limits.perIpDailyUpstream))) verdict = 'client';
		else if (!(await take('art-up', day(t), limits.dailyUpstream))) verdict = 'global';
		else if (!(await take('art-rate', minute(t), limits.perMinuteUpstream))) verdict = 'busy';
		if (verdict !== 'ok') for (const [s, k] of taken) await deps.store.increment(s, k, -1);
		return verdict;
	}

	async function upstream(id: string, kind: ArtKind, url: string, ip: string): Promise<Outcome> {
		const t = now();
		// 'art-off' is the emergency stop (pnpm ops stop art): it works without a redeploy, and cached images keep being served.
		if ((await deps.store.get('art-off', day(t))) > 0) return { res: none(CACHE_BACKOFF) };
		if ((await deps.store.get('art-breaker', bucket(t))) > 0) return { res: none(CACHE_BACKOFF) };
		const verdict = await reserve(t, ip);
		if (verdict === 'client') return { refused: 'client' };
		if (verdict === 'global') return { res: none(CACHE_BACKOFF) };
		if (verdict === 'busy')
			return {
				res: new Response(null, {
					status: 503,
					headers: { 'cache-control': 'no-store', 'retry-after': '5' }
				})
			};
		const img = await fetchImage(url, { fetch: deps.fetch });
		if (!img.ok) {
			await deps.store.increment('art-fail', day(t), 1);
			// 401/403/429 means the provider refuses us: stop calling it for a while instead of retrying per visitor.
			if (img.status === 401 || img.status === 403 || img.status === 429) {
				await deps.store.increment('art-breaker', bucket(t), 1);
			}
			return { res: none(CACHE_BACKOFF) };
		}
		return {
			res: new Response(img.bytes as BodyInit, {
				status: 200,
				headers: {
					'content-type': img.type,
					'content-length': String(img.bytes.byteLength),
					'cache-control': CACHE_OK,
					'vercel-cache-tag': tagOf(id),
					'cross-origin-resource-policy': 'same-origin'
				}
			})
		};
	}

	return async function serve(req: ArtRequest): Promise<Response> {
		if (deps.enabled === false) return none(CACHE_BACKOFF);
		// Cheap shape checks first: nothing below runs for junk, and junk URLs are cached as misses.
		if (req.hasQuery || !FILM_ID.test(req.id) || !isArtKind(req.kind)) return none(CACHE_MISSING);
		const kind = req.kind;
		// Only the canonical spelling of the path is served: an alias such as /art/%511/poster decodes to Q1 but would
		// be a second CDN cache key, and so a second provider fetch, for the same image.
		if (req.pathname !== `/art/${req.id}/${kind}` && req.pathname !== artPath(req.id, kind))
			return none(CACHE_MISSING);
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

		// Concurrent misses for one image share a single upstream fetch (and its one reservation).
		const key = `${req.id}/${kind}`;
		for (let attempt = 0; attempt < 2; attempt++) {
			let pending = inflight.get(key);
			const mine = !pending;
			if (!pending) {
				pending = upstream(req.id, kind, url, req.ip).finally(() => inflight.delete(key));
				inflight.set(key, pending);
			}
			const out = await pending;
			if ('res' in out) return out.res.clone();
			// The starter was over its own quota. Its refusal is not ours: only the starter gets it, uncached; a joiner tries once for itself.
			if (mine) return none('no-store', 429);
		}
		return none('no-store', 429);
	};
}
