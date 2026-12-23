// YouTube quota ledger (docs/SAFEGUARDS.md section 2): search <= 30/day, everything else <= 3,000 units/day.
// One row in `usage` (scope 'youtube') per Pacific day, because the provider resets at midnight Pacific.
// The cap is enforced inside one INSERT ... ON CONFLICT ... WHERE, so a rerun or a parallel run cannot pass it.
import { sql } from 'drizzle-orm';
import { usage } from '../db/schema';
import type { Db } from '../db/types';

export const YT_LIMITS = { units: 3000, searches: 30 };
export type Ledger = { spend(kind: 'units' | 'search', n: number): Promise<boolean> };

export const pacificDay = (d: Date) =>
	new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(d);

export function createYtLedger(db: Db, now: () => Date, limits = YT_LIMITS): Ledger {
	return {
		async spend(kind, n) {
			const col = kind === 'units' ? usage.ytUnits : usage.ytSearches;
			const field = kind === 'units' ? 'ytUnits' : 'ytSearches';
			const cap = kind === 'units' ? limits.units : limits.searches;
			if (n > cap) return false;
			const rows = await db
				.insert(usage)
				.values({ scope: 'youtube', day: pacificDay(now()), [field]: n })
				.onConflictDoUpdate({
					target: [usage.scope, usage.day],
					set: { [field]: sql`${col} + ${n}` },
					setWhere: sql`${col} + ${n} <= ${cap}`
				})
				.returning({ v: col });
			return rows.length === 1;
		}
	};
}
