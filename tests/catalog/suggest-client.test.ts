import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SuggestClient } from '../../src/lib/suggest-client';
import { allow, resetRateLimits } from '../../src/lib/server/ratelimit';

const item = { kind: 'film', id: 'Q1', label: 'Film', detail: '2000', href: '/film/Q1' };
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function fakeFetch() {
	const calls: string[] = [];
	const fn = vi.fn((url: string) => {
		calls.push(url);
		return Promise.resolve(new Response(JSON.stringify([item]), { status: 200 }));
	});
	return { fn: fn as unknown as typeof fetch, calls };
}

describe('SuggestClient', () => {
	it('debounces: only the last of several quick keystrokes reaches the server', async () => {
		const { fn, calls } = fakeFetch();
		const c = new SuggestClient(fn, 100);
		const a = c.query('sh');
		const b = c.query('shu');
		const d = c.query('shut');
		await vi.advanceTimersByTimeAsync(150);
		expect(calls).toEqual(['/api/suggest?q=shut']);
		expect(await a).toBeNull();
		expect(await b).toBeNull();
		expect(await d).toEqual([item]);
	});
	it('answers a repeated query from memory without a request', async () => {
		const { fn, calls } = fakeFetch();
		const c = new SuggestClient(fn, 10);
		const p = c.query('dune');
		await vi.advanceTimersByTimeAsync(20);
		await p;
		expect(await c.query('Dune ')).toEqual([item]);
		expect(calls).toHaveLength(1);
	});
	it('resolves null when cancelled and never throws on a failed request', async () => {
		const c = new SuggestClient(() => Promise.reject(new Error('offline')), 10);
		const p = c.query('dune');
		await vi.advanceTimersByTimeAsync(20);
		expect(await p).toBeNull();
		const q = c.query('dune2');
		c.cancel();
		await vi.advanceTimersByTimeAsync(50);
		expect(await q).toBeNull();
	});
	it('returns an empty list for a server error', async () => {
		const c = new SuggestClient(() => Promise.resolve(new Response('x', { status: 503 })), 10);
		const p = c.query('dune');
		await vi.advanceTimersByTimeAsync(20);
		expect(await p).toEqual([]);
	});
});

describe('allow', () => {
	it('lets a client through up to the limit inside the window, then refuses until it passes', () => {
		resetRateLimits();
		expect([1, 2, 3].map(() => allow('k', 3, 1000, 0))).toEqual([true, true, true]);
		expect(allow('k', 3, 1000, 10)).toBe(false);
		expect(allow('other', 3, 1000, 10)).toBe(true);
		expect(allow('k', 3, 1000, 1500)).toBe(true);
	});
});
