import { afterAll, beforeEach, expect, it } from 'vitest';
import { usage } from '../../src/lib/server/db/schema';
import { pruneUsage } from '../../src/lib/server/usage-prune';
import { testDb } from '../helpers/db';

const { db, close } = await testDb();
afterAll(close);
beforeEach(async () => {
	await db.delete(usage);
});

it('removes old per-client and per-minute rows and keeps daily totals and recent rows', async () => {
	const old = '2026-12-01';
	const fresh = '2026-12-23';
	await db.insert(usage).values([
		{ scope: 'art-ip:abc', day: old, aiTurns: 3 },
		{ scope: 'art-rate@10:01', day: old, aiTurns: 1 },
		{ scope: 'ip:def', day: old, aiTurns: 1 },
		{ scope: 'user:u1', day: old, aiTurns: 1 },
		{ scope: 'art-up', day: old, aiTurns: 50 },
		{ scope: 'neurons', day: old, aiNeurons: 100 },
		{ scope: 'youtube', day: old, ytUnits: 5 },
		{ scope: 'art-ip:abc', day: fresh, aiTurns: 1 }
	]);
	expect(await pruneUsage(db, new Date('2026-12-24T00:00:00Z'))).toBe(4);
	const left = (await db.select().from(usage)).map((r) => `${r.scope}|${r.day}`).sort();
	expect(left).toEqual([
		`art-ip:abc|${fresh}`,
		`art-up|${old}`,
		`neurons|${old}`,
		`youtube|${old}`
	]);
});
