// Drizzle-backed UsageStore over the `usage` table, primary key (scope, day).
//
// Mapping of the budget's (scope, key) onto (scope, day):
//  - key 'YYYY-MM-DD'        -> day = key, scope unchanged
//  - key 'YYYY-MM-DDTHH:mm'  -> day = the date part, scope = `${scope}@HH:mm` (one row per active minute)
// Column: scope 'neurons' uses ai_neurons, stored as neurons x 100 (integers; the budget deals in fractions);
// every other scope (user:<id>, ip:<hash>, rate, breaker) counts turns/calls in ai_turns.
// Every increment is ONE INSERT ... ON CONFLICT DO UPDATE ... RETURNING, so it is atomic on neon-http too.
import { sql } from 'drizzle-orm';
import { usage } from '../db/schema';
import type { Db } from '../db/types';
import type { UsageStore } from './budget';

const NEURON_SCALE = 100;

function locate(scope: string, key: string) {
	const isNeurons = scope === 'neurons';
	return {
		day: key.slice(0, 10),
		scope: key.length > 10 ? `${scope}@${key.slice(11)}` : scope,
		col: isNeurons ? usage.aiNeurons : usage.aiTurns,
		field: isNeurons ? ('aiNeurons' as const) : ('aiTurns' as const),
		scale: isNeurons ? NEURON_SCALE : 1
	};
}

export function createDbUsageStore(db: Db): UsageStore {
	return {
		async get(scope, key) {
			const l = locate(scope, key);
			const [row] = await db
				.select({ v: l.col })
				.from(usage)
				.where(sql`${usage.scope} = ${l.scope} and ${usage.day} = ${l.day}`);
			return (row?.v ?? 0) / l.scale;
		},
		async increment(scope, key, by) {
			const l = locate(scope, key);
			const delta = Math.round(by * l.scale);
			const [row] = await db
				.insert(usage)
				.values({ scope: l.scope, day: l.day, [l.field]: delta })
				.onConflictDoUpdate({
					target: [usage.scope, usage.day],
					set: { [l.field]: sql`${l.col} + ${delta}` }
				})
				.returning({ v: l.col });
			return row.v / l.scale;
		}
	};
}
