// Operator view of the free-tier counters kept in the `usage` table, and the emergency stop that needs no redeploy.
import { and, eq, like, or, sql } from 'drizzle-orm';
import { DEFAULT_LIMITS } from './ai/budget';
import { ART_LIMITS } from './art/serve';
import { usage } from './db/schema';
import type { Db } from './db/types';
import { pacificDay, YT_LIMITS } from './enrich/ledger';

export type Line = { name: string; used: number; limit: number; pct: number; note?: string };
const line = (name: string, used: number, limit: number, note?: string): Line => ({
	name,
	used,
	limit,
	pct: limit ? Math.round((used / limit) * 1000) / 10 : 0,
	note
});

/** Stops are per UTC day: AI uses the budget's own `breaker` scope, artwork uses `art-off`. */
export const STOPS = { art: 'art-off', ai: 'breaker' } as const;
export type Stop = keyof typeof STOPS;

export async function setStop(db: Db, what: Stop, on: boolean, now: Date) {
	const day = now.toISOString().slice(0, 10);
	if (!on) {
		await db.delete(usage).where(and(eq(usage.scope, STOPS[what]), eq(usage.day, day)));
		return;
	}
	await db
		.insert(usage)
		.values({ scope: STOPS[what], day, aiTurns: 1 })
		.onConflictDoUpdate({ target: [usage.scope, usage.day], set: { aiTurns: 1 } });
}

export async function usageReport(db: Db, now: Date): Promise<Line[]> {
	const day = now.toISOString().slice(0, 10);
	const pday = pacificDay(now);
	const rows = await db
		.select()
		.from(usage)
		.where(or(eq(usage.day, day), eq(usage.day, pday), like(usage.scope, 'art-%')));
	const sum = (
		pred: (r: (typeof rows)[number]) => boolean,
		f: (r: (typeof rows)[number]) => number
	) => rows.filter(pred).reduce((a, r) => a + f(r), 0);
	const today = (scope: string) => (r: (typeof rows)[number]) => r.scope === scope && r.day === day;
	const ytRow = rows.find((r) => r.scope === 'youtube' && r.day === pday);
	const clients = rows.filter((r) => r.scope.startsWith('art-ip:') && r.day === day);
	const artUp = sum(today('art-up'), (r) => r.aiTurns);
	const size = (await db.execute<{ n: number }>(
		sql`select (pg_database_size(current_database()) / 1048576)::int as n`
	)) as { rows: Array<{ n: number }> };
	const dbBytes = size.rows[0]?.n ?? 0;
	return [
		line(
			'artwork provider fetches today',
			artUp,
			ART_LIMITS.dailyUpstream,
			'Trakt image CDN, UTC day'
		),
		line(
			'artwork fetch failures today',
			sum(today('art-fail'), (r) => r.aiTurns),
			50,
			'alarm level, not a quota'
		),
		line(
			'artwork busiest client today',
			Math.max(0, ...clients.map((r) => r.aiTurns)),
			ART_LIMITS.perIpDailyUpstream,
			`${clients.length} client(s) fetched`
		),
		line(
			'artwork emergency stop',
			sum(today('art-off'), (r) => r.aiTurns),
			1,
			'1 = stopped until 00:00 UTC'
		),
		line(
			'Workers AI neurons today',
			sum(today('neurons'), (r) => r.aiNeurons) / 100,
			DEFAULT_LIMITS.dailyNeuronBudget,
			'app budget; the account allowance is 10,000 and shared'
		),
		line(
			'AI emergency stop',
			sum(today('breaker'), (r) => r.aiTurns),
			1,
			'1 = stopped until 00:00 UTC'
		),
		line(
			'YouTube units today (Pacific)',
			ytRow?.ytUnits ?? 0,
			YT_LIMITS.units,
			'an estimate: other uses of the key are not seen'
		),
		line('YouTube searches today (Pacific)', ytRow?.ytSearches ?? 0, YT_LIMITS.searches),
		line('Neon database size (MB)', Number(dbBytes), 1024, '1 GB per project on Free')
	];
}
