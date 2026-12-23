import { describe, expect, it } from 'vitest';
import {
	DEFAULT_LIMITS,
	createBudget,
	type BudgetLimits,
	type UsageStore
} from '../../src/lib/server/ai/budget';

function memoryStore(): UsageStore & { data: Map<string, number> } {
	const data = new Map<string, number>();
	return {
		data,
		get(scope, key) {
			return Promise.resolve(data.get(`${scope}|${key}`) ?? 0);
		},
		increment(scope, key, by) {
			const v = (data.get(`${scope}|${key}`) ?? 0) + by;
			data.set(`${scope}|${key}`, v);
			return Promise.resolve(v);
		}
	};
}

function setup(over: Partial<BudgetLimits> = {}, start = '2026-12-24T10:00:00Z') {
	let t = new Date(start).getTime();
	const store = memoryStore();
	const budget = createBudget(
		store,
		{ ...DEFAULT_LIMITS, reserveNeurons: 60, ...over },
		() => new Date(t)
	);
	return {
		store,
		budget,
		advance: (ms: number) => (t += ms),
		setTime: (iso: string) => (t = new Date(iso).getTime())
	};
}
const anon = { ipHash: 'h1' };

describe('defaults (SAFEGUARDS section 3)', () => {
	it('are the conservative values, not the handoff numbers', () => {
		expect(DEFAULT_LIMITS).toEqual({
			enabled: true,
			dailyNeuronBudget: 5000,
			reserveNeurons: 200,
			userTurnsPerDay: 10,
			ipTurnsPerDay: 3,
			callsPerMinute: 20
		});
	});
});

describe('kill switch', () => {
	it('refuses everything when disabled', async () => {
		const { budget } = setup({ enabled: false });
		expect(await budget.reserve({ userId: 'u1', ipHash: 'h' })).toEqual({
			ok: false,
			reason: 'disabled'
		});
	});
});

describe('turn limits', () => {
	it('allows 3 anonymous turns per IP hash, then refuses', async () => {
		const { budget } = setup();
		for (let i = 0; i < 3; i++) expect((await budget.reserve(anon)).ok).toBe(true);
		expect(await budget.reserve(anon)).toEqual({ ok: false, reason: 'ip_limit' });
		expect((await budget.reserve({ ipHash: 'h2' })).ok).toBe(true);
	});
	it('allows 10 turns per signed-in user and ignores the IP for them', async () => {
		const { budget } = setup();
		for (let i = 0; i < 10; i++)
			expect((await budget.reserve({ userId: 'u1', ipHash: 'h1' })).ok).toBe(true);
		expect(await budget.reserve({ userId: 'u1', ipHash: 'h1' })).toEqual({
			ok: false,
			reason: 'user_limit'
		});
		expect((await budget.reserve({ userId: 'u2', ipHash: 'h1' })).ok).toBe(true);
	});
	it('resets at 00:00 UTC', async () => {
		const { budget, setTime } = setup({}, '2026-12-24T23:59:00Z');
		for (let i = 0; i < 3; i++) await budget.reserve(anon);
		expect((await budget.reserve(anon)).ok).toBe(false);
		setTime('2026-12-25T00:00:00Z');
		expect((await budget.reserve(anon)).ok).toBe(true);
	});
	it('does not charge a turn for a request refused by another limit', async () => {
		const { budget, store } = setup({ dailyNeuronBudget: 100 });
		expect((await budget.reserve(anon)).ok).toBe(true);
		expect(await budget.reserve(anon)).toEqual({ ok: false, reason: 'budget' });
		expect(await store.get('ip:h1', '2026-12-24')).toBe(1);
	});
});

describe('neuron budget', () => {
	it('reserves 60 per call and refuses when the reservation would exceed the budget', async () => {
		const { budget, store } = setup({ dailyNeuronBudget: 130, ipTurnsPerDay: 99 });
		expect((await budget.reserve(anon)).ok).toBe(true);
		expect((await budget.reserve(anon)).ok).toBe(true);
		expect(await store.get('neurons', '2026-12-24')).toBe(120);
		expect(await budget.reserve(anon)).toEqual({ ok: false, reason: 'budget' });
		expect(await store.get('neurons', '2026-12-24')).toBe(120);
	});
	it('reconciles the reservation to actual usage', async () => {
		const { budget, store } = setup();
		const r = await budget.reserve(anon);
		if (!r.ok) throw new Error('expected ok');
		await budget.reconcile(r.ticket, { spent: 32.5, unknownAttempts: 0 });
		expect(await store.get('neurons', '2026-12-24')).toBeCloseTo(32.5);
	});
	it('keeps one reservation when a single request has unknown cost', async () => {
		const { budget, store } = setup();
		const r = await budget.reserve(anon);
		if (!r.ok) throw new Error('expected ok');
		await budget.reconcile(r.ticket, { spent: 0, unknownAttempts: 1 });
		expect(await store.get('neurons', '2026-12-24')).toBe(60);
	});
	it('charges a full reservation per unknown request, plus what is known', async () => {
		const { budget, store } = setup();
		const r = await budget.reserve(anon);
		if (!r.ok) throw new Error('expected ok');
		await budget.reconcile(r.ticket, { spent: 0, unknownAttempts: 2 });
		expect(await store.get('neurons', '2026-12-24')).toBe(120);
		await budget.reconcile(r.ticket, { spent: 40, unknownAttempts: 1 }); // a second call's worth, for the sum check
		expect(await store.get('neurons', '2026-12-24')).toBe(120 + 40);
	});
	it('reconciles into the day of the reservation if midnight passes mid-call', async () => {
		const { budget, store, setTime } = setup({}, '2026-12-24T23:59:59Z');
		const r = await budget.reserve(anon);
		if (!r.ok) throw new Error('expected ok');
		setTime('2026-12-25T00:00:01Z');
		await budget.reconcile(r.ticket, { spent: 10, unknownAttempts: 0 });
		expect(await store.get('neurons', '2026-12-24')).toBe(10);
		expect(await store.get('neurons', '2026-12-25')).toBe(0);
	});
});

describe('global rate cap', () => {
	it('allows 20 calls per minute, then refuses until the next minute', async () => {
		const { budget, advance } = setup({ ipTurnsPerDay: 99, dailyNeuronBudget: 1e6 });
		for (let i = 0; i < 20; i++) expect((await budget.reserve({ ipHash: `h${i}` })).ok).toBe(true);
		expect(await budget.reserve({ ipHash: 'x' })).toEqual({ ok: false, reason: 'rate' });
		advance(60_000);
		expect((await budget.reserve({ ipHash: 'x' })).ok).toBe(true);
	});
});

describe('circuit breaker', () => {
	it('turns AI off after a quota error until 00:00 UTC', async () => {
		const { budget, setTime } = setup({}, '2026-12-24T22:00:00Z');
		await budget.tripBreaker();
		expect(await budget.reserve({ ipHash: 'a' })).toEqual({ ok: false, reason: 'breaker' });
		setTime('2026-12-24T23:59:59Z');
		expect((await budget.reserve({ ipHash: 'a' })).ok).toBe(false);
		setTime('2026-12-25T00:00:00Z');
		expect((await budget.reserve({ ipHash: 'a' })).ok).toBe(true);
	});
});
