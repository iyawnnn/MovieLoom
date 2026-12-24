// Embeds a viewer's request for semantic retrieval, inside the same free-tier guards as the companion: the shared daily
// neuron counter, the circuit breaker, a per-visitor rate and a small cache, so a repeated request costs nothing.
// Any failure returns null and the caller carries on with catalog labels only.
import { allow } from '../ratelimit';
import type { QueryEmbedder } from '../catalog/semantic';
import { embed } from './embed';
import type { BudgetLimits, UsageStore } from './budget';

/**
 * A short request is a few dozen tokens: about 0.05 neuron. Embeddings get their own daily allowance, counted in calls,
 * so they can never use up the chat budget; every 10th call is also booked on the shared neuron counter (0.5 per call
 * would be honest, 1 per ten is the conservative integer: 1,000 calls a day is about 50 neurons of real cost).
 */
export const EMBED_LIMITS = { siteCallsPerDay: 1000, userCallsPerDay: 40, ipCallsPerDay: 15 };
const cache = new Map<string, number[]>();
const MAX_CACHE = 200;
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 300);

export function createQueryEmbedder(d: {
	accountId?: string;
	token?: string;
	fetch: typeof fetch;
	store: UsageStore;
	limits: BudgetLimits;
	/** Who is asking: `user:<id>` or `ip:<hashed network>`. Rate limit and durable daily cap are keyed on it. */
	whoScope: string;
	now?: () => Date;
}): QueryEmbedder | undefined {
	if (!d.accountId || !d.token || !d.limits.enabled) return undefined;
	const { accountId, token } = d;
	return async (text) => {
		const key = norm(text);
		if (key.length < 3) return null;
		const hit = cache.get(key);
		if (hit) return hit;
		if (!allow(d.whoScope, 20, 60_000)) return null;
		const day = (d.now?.() ?? new Date()).toISOString().slice(0, 10);
		const taken: [string, number][] = [];
		const take = async (scope: string, max: number) => {
			const v = await d.store.increment(scope, day, 1);
			taken.push([scope, 1]);
			return v <= max;
		};
		try {
			if ((await d.store.get('breaker', day)) > 0) return null;
			// Increment first, roll back on refusal: concurrent requests cannot both slip under a cap.
			const ok =
				(await take(
					`embed:${d.whoScope}`,
					d.whoScope.startsWith('user:') ? EMBED_LIMITS.userCallsPerDay : EMBED_LIMITS.ipCallsPerDay
				)) && (await take('embed:site', EMBED_LIMITS.siteCallsPerDay));
			if (!ok) {
				for (const [scope, by] of taken) await d.store.increment(scope, day, -by);
				return null;
			}
			const n = await d.store.get('embed:site', day);
			if (n % 10 === 0) await d.store.increment('neurons', day, 1);
			const [v] = await embed({ accountId, token, fetch: d.fetch, timeoutMs: 4_000 }, [key]);
			if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value!);
			cache.set(key, v);
			return v;
		} catch {
			return null;
		}
	};
}
