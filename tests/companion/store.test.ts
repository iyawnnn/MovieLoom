import { afterAll, describe, expect, it } from 'vitest';
import { usage } from '../../src/lib/server/db/schema';
import { createDbUsageStore } from '../../src/lib/server/ai/store';
import { createBudget, DEFAULT_LIMITS } from '../../src/lib/server/ai/budget';
import { testDb } from '../helpers/db';

describe('createDbUsageStore', async () => {
	const { db, close } = await testDb();
	afterAll(close);
	const store = createDbUsageStore(db);

	it('reads zero for a counter that does not exist', async () => {
		expect(await store.get('user:u0', '2026-12-24')).toBe(0);
	});

	it('does not lose concurrent increments (one upsert statement each)', async () => {
		const results = await Promise.all(
			Array.from({ length: 25 }, () => store.increment('user:u1', '2026-12-24', 1))
		);
		expect(await store.get('user:u1', '2026-12-24')).toBe(25);
		expect(new Set(results).size).toBe(25); // each caller saw a distinct new value
		expect(Math.max(...results)).toBe(25);
	});

	it('keeps fractional neurons to two decimals and supports negative deltas', async () => {
		await store.increment('neurons', '2026-12-24', 350);
		expect(await store.increment('neurons', '2026-12-24', -350 + 32.5)).toBe(32.5);
		expect(await store.get('neurons', '2026-12-24')).toBe(32.5);
		const [row] = await db.select().from(usage);
		expect(Number.isInteger(row.aiNeurons)).toBe(true);
	});

	it('maps a UTC minute key onto the day with the minute in the scope', async () => {
		await store.increment('rate', '2026-12-24T10:05', 2);
		await store.increment('rate', '2026-12-24T10:06', 1);
		expect(await store.get('rate', '2026-12-24T10:05')).toBe(2);
		expect(await store.get('rate', '2026-12-24T10:06')).toBe(1);
		expect(await store.get('rate', '2026-12-25T10:05')).toBe(0);
	});

	it('keeps scopes and days apart', async () => {
		await store.increment('ip:abc', '2026-12-24', 3);
		expect(await store.get('ip:abc', '2026-12-25')).toBe(0);
		expect(await store.get('ip:abd', '2026-12-24')).toBe(0);
	});

	it('enforces the per-IP limit under concurrent reservations', async () => {
		const budget = createBudget(store, DEFAULT_LIMITS, () => new Date('2026-12-26T10:00:00Z'));
		const rs = await Promise.all(
			Array.from({ length: 8 }, () => budget.reserve({ ipHash: 'burst' }))
		);
		expect(rs.filter((r) => r.ok)).toHaveLength(DEFAULT_LIMITS.ipTurnsPerDay);
		expect(await store.get('ip:burst', '2026-12-26')).toBe(DEFAULT_LIMITS.ipTurnsPerDay);
		expect(await store.get('neurons', '2026-12-26')).toBe(
			DEFAULT_LIMITS.ipTurnsPerDay * DEFAULT_LIMITS.reserveNeurons
		);
	});

	it('never spends more than the shared daily budget when many users ask at once', async () => {
		const budget = createBudget(store, DEFAULT_LIMITS, () => new Date('2026-12-27T10:00:00Z'));
		const rs = await Promise.all(
			Array.from({ length: 60 }, (_, i) => budget.reserve({ userId: `u${i}`, ipHash: `h${i}` }))
		);
		const cap = Math.floor(DEFAULT_LIMITS.dailyNeuronBudget / DEFAULT_LIMITS.reserveNeurons);
		// The per-minute cap (20) bites before the neuron budget (14 turns) does with this many callers.
		expect(rs.filter((r) => r.ok).length).toBeLessThanOrEqual(
			Math.min(cap, DEFAULT_LIMITS.callsPerMinute)
		);
		expect(await store.get('neurons', '2026-12-27')).toBeLessThanOrEqual(
			DEFAULT_LIMITS.dailyNeuronBudget
		);
		// Refusals gave back what they took: counters equal accepted turns, nothing leaked.
		const ok = rs.filter((r) => r.ok).length;
		expect(await store.get('rate', '2026-12-27T10:00')).toBe(ok);
		expect(await store.get('neurons', '2026-12-27')).toBe(ok * DEFAULT_LIMITS.reserveNeurons);
	});
});
