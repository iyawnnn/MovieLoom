import { describe, expect, it } from 'vitest';
import type { UsageStore } from '../../src/lib/server/ai/budget';
import { createArtServer, CACHE_OK, type ArtDeps } from '../../src/lib/server/art/serve';

const mem = (): UsageStore & { m: Map<string, number> } => {
	const m = new Map<string, number>();
	return {
		m,
		get: (s, k) => Promise.resolve(m.get(`${s}|${k}`) ?? 0),
		increment: (s, k, by) => {
			const v = (m.get(`${s}|${k}`) ?? 0) + by;
			m.set(`${s}|${k}`, v);
			return Promise.resolve(v);
		}
	};
};
const SRC = (id: string, kind: string) => `https://media.trakt.tv/movies/${id}/medium/${kind}.webp`;

function rig(o: Partial<ArtDeps> & { status?: number; bytes?: number; type?: string } = {}) {
	let clock = new Date('2026-12-24T10:00:00Z');
	const calls: string[] = [];
	const store = mem();
	const looked: string[] = [];
	const serve = createArtServer({
		store,
		now: () => clock,
		lookup: (id, kind) => {
			looked.push(`${id}/${kind}`);
			return Promise.resolve(id === 'Q404' ? null : SRC(id.slice(1), kind));
		},
		fetch: ((u: string) => {
			calls.push(u);
			return Promise.resolve(
				new Response(new Uint8Array(o.bytes ?? 5000), {
					status: o.status ?? 200,
					headers: { 'content-type': o.type ?? 'image/webp' }
				})
			);
		}) as unknown as typeof fetch,
		...o
	});
	const req = (id: string, kind = 'poster', extra: Record<string, unknown> = {}) =>
		serve({ id, kind, pathname: `/art/${id}/${kind}`, hasQuery: false, ip: '1.1.1.1', ...extra });
	return { req, calls, store, looked, advance: (ms: number) => (clock = new Date(+clock + ms)) };
}

describe('art server', () => {
	it('serves the image once with long CDN and browser caching', async () => {
		const r = rig();
		const res = await r.req('Q1');
		expect(res.status).toBe(200);
		expect(res.headers.get('content-type')).toBe('image/webp');
		expect(res.headers.get('cache-control')).toBe(CACHE_OK);
		expect(res.headers.get('cache-control')).toMatch(/s-maxage=2592000/);
		expect(res.headers.get('vercel-cache-tag')).toBe('art,art-Q1');
		expect(res.headers.has('set-cookie')).toBe(false);
		expect((await res.arrayBuffer()).byteLength).toBe(5000);
		expect(r.calls).toEqual([SRC('1', 'poster')]);
		expect(r.store.m.get('art-up|2026-12-24')).toBe(1);
	});

	it('rejects junk before touching the database or the provider', async () => {
		const r = rig();
		for (const [id, kind, q] of [
			['../etc', 'poster', false],
			['Q1', 'logo', false],
			['Q1', 'poster', true],
			['q1', 'poster', false],
			['T', 'poster', false],
			['X1', 'poster', false],
			['Q' + '9'.repeat(40), 'poster', false]
		] as const) {
			const res = await r.req(id, kind, { hasQuery: q });
			expect(res.status).toBe(404);
			expect(res.headers.get('cache-control')).toMatch(/s-maxage=3600/);
		}
		expect(r.looked).toEqual([]);
		expect(r.calls).toEqual([]);
	});

	it('serves only the canonical path: encoded aliases are one more cache key for the same image', async () => {
		const r = rig();
		for (const pathname of [
			'/art/%511/poster', // decodes to Q1
			'/art/Q1/%70oster', // decodes to poster
			'/art/Q1/poster/',
			'//art/Q1/poster',
			'/art/q%31/poster'
		]) {
			const res = await r.req('Q1', 'poster', { pathname });
			expect(res.status, pathname).toBe(404);
			expect(res.headers.get('cache-control')).toMatch(/s-maxage=3600/);
		}
		expect(r.looked).toEqual([]);
		expect(r.calls).toEqual([]);
		expect(
			(await r.req('ml:a-film', 'poster', { pathname: '/art/ml%3Aa-film/poster' })).status
		).toBe(
			404 // no such film in the rig, but the encoded colon form is an accepted spelling
		);
		expect(r.looked).toEqual(['ml:a-film/poster']);
	});

	it('limits the provider fetches one client can cause, without touching the shared budget', async () => {
		const r = rig({ limits: { perIpDailyUpstream: 3 } });
		const codes: number[] = [];
		for (let n = 1; n <= 5; n++) codes.push((await r.req(`Q${n}`)).status);
		expect(codes).toEqual([200, 200, 200, 429, 429]);
		expect(r.calls).toHaveLength(3);
		expect(r.store.m.get('art-up|2026-12-24')).toBe(3); // refused requests were rolled back
		expect((await r.req('Q9', 'poster', { ip: '9.9.9.9' })).status).toBe(200); // another client is unaffected
		r.advance(86_400_000);
		expect((await r.req('Q10')).status).toBe(200);
	});

	it('does not hand one client quota refusal to other clients or cache it', async () => {
		const r = rig({ limits: { perIpDailyUpstream: 1 } });
		expect((await r.req('Q1')).status).toBe(200); // uses its whole share
		const refused = await r.req('Q2'); // same client, second image
		expect(refused.status).toBe(429);
		expect(refused.headers.get('cache-control')).toBe('no-store');
		// Another client asking for that same image is served, not refused.
		expect((await r.req('Q2', 'poster', { ip: '8.8.8.8' })).status).toBe(200);
	});

	it('lets a joiner try for itself when the client that started the fetch was over quota', async () => {
		const r = rig({ limits: { perIpDailyUpstream: 1 } });
		await r.req('Q1'); // client 1.1.1.1 is now at its limit
		const [a, b] = await Promise.all([
			r.req('Q5'), // starts the shared fetch and is refused for its own quota
			r.req('Q5', 'poster', { ip: '7.7.7.7' }) // joins it, must still get the image
		]);
		expect(a.status).toBe(429);
		expect(b.status).toBe(200);
	});

	it('answers a film without a stored image from the database alone', async () => {
		const r = rig();
		expect((await r.req('Q404')).status).toBe(404);
		expect(r.calls).toEqual([]);
		expect(r.store.m.size).toBe(0);
	});

	it('shares one provider call between concurrent requests for the same image', async () => {
		const r = rig();
		const all = await Promise.all(Array.from({ length: 12 }, () => r.req('Q1')));
		expect(all.every((x) => x.status === 200)).toBe(true);
		expect(await Promise.all(all.map(async (x) => (await x.arrayBuffer()).byteLength))).toEqual(
			Array(12).fill(5000)
		);
		expect(r.calls).toHaveLength(1);
	});

	it('stops at the daily provider cap and does not count refused requests', async () => {
		const r = rig({ limits: { dailyUpstream: 3, perMinuteUpstream: 99 } });
		const codes: number[] = [];
		for (let n = 1; n <= 6; n++) codes.push((await r.req(`Q${n}`)).status);
		expect(codes).toEqual([200, 200, 200, 404, 404, 404]);
		expect(r.calls).toHaveLength(3);
		expect(r.store.m.get('art-up|2026-12-24')).toBe(3);
		r.advance(86_400_000); // next UTC day
		expect((await r.req('Q7')).status).toBe(200);
	});

	it('stops at the per-minute cap, and tells the browser to ask again instead of caching a miss', async () => {
		const r = rig({ limits: { perMinuteUpstream: 2 } });
		const res = [];
		for (let n = 1; n <= 4; n++) res.push(await r.req(`Q${n}`));
		expect(res.map((x) => x.status)).toEqual([200, 200, 503, 503]);
		expect(res[2].headers.get('cache-control')).toBe('no-store');
		expect(res[2].headers.get('retry-after')).toBe('5');
		r.advance(60_000);
		expect((await r.req('Q9')).status).toBe(200);
	});

	it.each([403, 429])('backs off for a while after the provider answers %i', async (status) => {
		const r = rig({ status });
		expect((await r.req('Q1')).status).toBe(404);
		expect(r.calls).toHaveLength(1);
		for (const n of [2, 3, 4]) expect((await r.req(`Q${n}`)).status).toBe(404);
		expect(r.calls).toHaveLength(1); // the breaker is open: no more provider calls
		r.advance(16 * 60_000);
		await r.req('Q5');
		expect(r.calls).toHaveLength(2);
	});

	it('does not open the breaker for an ordinary failure, and caches the miss briefly', async () => {
		const r = rig({ type: 'text/html' });
		const res = await r.req('Q1');
		expect(res.status).toBe(404);
		expect(res.headers.get('cache-control')).toMatch(/s-maxage=60/);
		await r.req('Q2');
		expect(r.calls).toHaveLength(2);
		expect(r.store.m.get('art-fail|2026-12-24')).toBe(2);
	});

	it('limits one address per minute without touching the provider', async () => {
		const r = rig({ limits: { perIpPerMinute: 3 } });
		const codes: number[] = [];
		for (let n = 1; n <= 5; n++) codes.push((await r.req('Q404')).status);
		expect(codes).toEqual([404, 404, 404, 429, 429]);
		expect((await r.req('Q404', 'poster', { ip: '2.2.2.2' })).status).toBe(404);
		const limited = await r.req('Q404');
		expect(limited.headers.get('cache-control')).toBe('no-store');
	});

	it('answers with a short-lived miss, not an error, when the database is down', async () => {
		const r = rig({
			lookup: () => Promise.reject(new Error('select "x" from images where id = $1'))
		});
		const res = await r.req('Q1');
		expect(res.status).toBe(404);
		expect(res.headers.get('cache-control')).toMatch(/s-maxage=60/);
		expect(r.calls).toEqual([]);
	});

	it('stops calling the provider when the emergency stop row is set, without a redeploy', async () => {
		const r = rig();
		await r.store.increment('art-off', '2026-12-24', 1);
		expect((await r.req('Q1')).status).toBe(404);
		expect(r.calls).toEqual([]);
		r.advance(86_400_000); // the stop lasts until the end of the UTC day
		expect((await r.req('Q1')).status).toBe(200);
	});

	it('is switched off by the kill switch', async () => {
		const r = rig({ enabled: false });
		expect((await r.req('Q1')).status).toBe(404);
		expect(r.looked).toEqual([]);
	});
});
