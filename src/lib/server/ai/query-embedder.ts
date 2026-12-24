// Embeds a viewer's request for semantic retrieval, inside the same free-tier guards as the companion: the shared daily
// neuron counter, the circuit breaker, a per-visitor rate and a small cache, so a repeated request costs nothing.
// Any failure returns null and the caller carries on with catalog labels only.
import { allow } from '../ratelimit';
import type { QueryEmbedder } from '../catalog/semantic';
import { embed } from './embed';
import type { BudgetLimits, UsageStore } from './budget';

/** A short request is a few dozen tokens: well under 0.1 neuron. Charged generously so the counter never under-reports. */
const NEURONS_PER_CALL = 2;
const cache = new Map<string, number[]>();
const MAX_CACHE = 200;
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 300);

export function createQueryEmbedder(d: {
	accountId?: string;
	token?: string;
	fetch: typeof fetch;
	store: UsageStore;
	limits: BudgetLimits;
	/** Who is asking, for the rate limit (hashed visitor key or user id). */
	who: string;
	now?: () => Date;
}): QueryEmbedder | undefined {
	if (!d.accountId || !d.token || !d.limits.enabled) return undefined;
	const { accountId, token } = d;
	return async (text) => {
		const key = norm(text);
		if (key.length < 3) return null;
		const hit = cache.get(key);
		if (hit) return hit;
		if (!allow(`embed:${d.who}`, 20, 60_000)) return null;
		const day = (d.now?.() ?? new Date()).toISOString().slice(0, 10);
		try {
			if ((await d.store.get('breaker', day)) > 0) return null;
			if (
				(await d.store.increment('neurons', day, NEURONS_PER_CALL)) > d.limits.dailyNeuronBudget
			) {
				await d.store.increment('neurons', day, -NEURONS_PER_CALL);
				return null;
			}
			const [v] = await embed({ accountId, token, fetch: d.fetch, timeoutMs: 4_000 }, [key]);
			if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value!);
			cache.set(key, v);
			return v;
		} catch {
			return null;
		}
	};
}
