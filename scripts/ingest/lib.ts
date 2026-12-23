// Shared setup for the live ingest entry points. Run with `node --env-file=.env` through tsx (see package.json).
// Never prints env values. Same driver as src/lib/server/db/index.ts, without importing $app/env.
import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import * as schema from '../../src/lib/server/db/schema';
import type { Db } from '../../src/lib/server/db/types';

export function need(name: string): string {
	const v = process.env[name];
	if (!v) throw new Error(`${name} is not set (run with node --env-file=.env)`);
	return v;
}

export const connect = (): Db => drizzle(neon(need('DATABASE_URL')), { schema });

/** Contact URL only, never a personal email (WDQS policy). */
export const userAgent = () => `MovieLoom/2.0 (${need('UA_CONTACT')}) ingest`;

/** Real fetch/sleep/clock; `stats` counts requests by HTTP status so a run can prove 0 x 429. */
export function live() {
	const stats = { requests: 0, byStatus: {} as Record<string, number>, stamps: [] as number[] };
	return {
		stats,
		fetch: async (u: string | URL | Request, i?: RequestInit) => {
			stats.requests++;
			stats.stamps.push(Date.now());
			const res = await fetch(u, i);
			stats.byStatus[res.status] = (stats.byStatus[res.status] ?? 0) + 1;
			return res;
		},
		sleep: (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
		now: () => Date.now()
	};
}

/** Highest number of requests started inside any 60 s window. */
export function peakPerMinute(stamps: number[]): number {
	return Math.max(0, ...stamps.map((t) => stamps.filter((x) => x >= t && x < t + 60_000).length));
}

export function arg(name: string, def?: string): string | undefined {
	const i = process.argv.indexOf(`--${name}`);
	return i >= 0 ? process.argv[i + 1] : def;
}
