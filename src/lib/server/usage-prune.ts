// The usage table gets a row per client per day (art-ip:, ip:, user:) and per active minute (rate@, art-rate@).
// Those only matter while their window is open; the daily totals are kept for reporting.
import { and, lt, notInArray } from 'drizzle-orm';
import { usage } from './db/schema';
import type { Db } from './db/types';

const KEEP_FOREVER = ['neurons', 'youtube', 'art-up', 'art-fail'];

export async function pruneUsage(db: Db, now: Date, keepDays = 14): Promise<number> {
	const cutoff = new Date(now.getTime() - keepDays * 86_400_000).toISOString().slice(0, 10);
	const gone = await db
		.delete(usage)
		.where(and(lt(usage.day, cutoff), notInArray(usage.scope, KEEP_FOREVER)))
		.returning({ scope: usage.scope });
	return gone.length;
}
