import { createHmac } from 'node:crypto';
import { clientNet } from './art/client';

// Best-effort per-instance limiter for cheap, high-frequency endpoints (suggestions). Serverless instances do not share
// memory, so this only blunts a single client hammering one instance; the real caps (lookups, AI turns) live in the usage
// store. shortcut: in-memory sliding window, upgrade to the usage store if suggestions ever need a hard global cap.
const hits = new Map<string, number[]>();
const MAX_KEYS = 5_000;

export function allow(key: string, max: number, windowMs: number, now = Date.now()): boolean {
	const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
	if (recent.length >= max) {
		hits.set(key, recent);
		return false;
	}
	recent.push(now);
	hits.set(key, recent);
	if (hits.size > MAX_KEYS)
		for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
	return true;
}

export const resetRateLimits = () => hits.clear();

/** Keyed hash of the visitor's network (IPv6 as its /64), the one key every per-visitor daily cap counts under. */
export const visitorKey = (ip: string, secret: string) =>
	createHmac('sha256', secret).update(clientNet(ip)).digest('hex').slice(0, 32);
