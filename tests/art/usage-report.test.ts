import { afterAll, beforeEach, expect, it } from 'vitest';
import { usage } from '../../src/lib/server/db/schema';
import { setStop, usageReport } from '../../src/lib/server/usage-report';
import { testDb } from '../helpers/db';

const { db, close } = await testDb();
afterAll(close);
beforeEach(async () => {
	await db.delete(usage);
});
const now = new Date('2026-12-24T10:00:00Z');
const get = async (name: string) =>
	(await usageReport(db, now)).find((l) => l.name.startsWith(name))!;

it('reports counters against the budgets', async () => {
	await db.insert(usage).values([
		{ scope: 'art-up', day: '2026-12-24', aiTurns: 250 },
		{ scope: 'art-ip:aa', day: '2026-12-24', aiTurns: 40 },
		{ scope: 'neurons', day: '2026-12-24', aiNeurons: 100_000 }
	]);
	expect(await get('artwork provider')).toMatchObject({ used: 250, limit: 1000, pct: 25 });
	expect(await get('artwork busiest')).toMatchObject({ used: 40, limit: 200 });
	expect(await get('Workers AI')).toMatchObject({ used: 1000, limit: 5000, pct: 20 });
});

it('stops and resumes artwork and AI without touching other rows', async () => {
	await setStop(db, 'art', true, now);
	await setStop(db, 'ai', true, now);
	await setStop(db, 'art', true, now); // idempotent
	expect((await get('artwork emergency')).used).toBe(1);
	expect((await get('AI emergency')).used).toBe(1);
	await setStop(db, 'art', false, now);
	expect((await get('artwork emergency')).used).toBe(0);
	expect((await get('AI emergency')).used).toBe(1);
});
