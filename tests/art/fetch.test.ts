import { describe, expect, it } from 'vitest';
import { fetchImage } from '../../src/lib/server/art/fetch';

const img = (type = 'image/webp', size = 3000, status = 200) =>
	new Response(new Uint8Array(size), { status, headers: { 'content-type': type } });
const f = (r: Response | Error) =>
	(() => (r instanceof Error ? Promise.reject(r) : Promise.resolve(r))) as unknown as typeof fetch;
const URL1 = 'https://media.trakt.tv/movies/1/medium/poster.webp';

describe('fetchImage', () => {
	it('accepts an image, sends no referrer or cookies, and bounds the request', async () => {
		let init: RequestInit | undefined;
		const out = await fetchImage(URL1, {
			fetch: ((_u: string, i: RequestInit) => {
				init = i;
				return Promise.resolve(img());
			}) as unknown as typeof fetch
		});
		expect(out).toMatchObject({ ok: true, type: 'image/webp', status: 200 });
		expect(init).toMatchObject({
			redirect: 'manual',
			credentials: 'omit',
			referrerPolicy: 'no-referrer'
		});
		expect(init?.signal).toBeInstanceOf(AbortSignal);
	});
	it('follows a redirect only to another allowlisted host', async () => {
		const hops: string[] = [];
		const fetcher = ((u: string) => {
			hops.push(u);
			return Promise.resolve(
				hops.length === 1
					? new Response(null, {
							status: 302,
							headers: { location: 'https://walter-r2.trakt.tv/images/p.webp' }
						})
					: img()
			);
		}) as unknown as typeof fetch;
		expect((await fetchImage(URL1, { fetch: fetcher })).ok).toBe(true);
		expect(hops).toEqual([URL1, 'https://walter-r2.trakt.tv/images/p.webp']);
	});
	it('refuses a redirect to another host, a sibling trakt.tv host, http, and a loop', async () => {
		const redirectTo = (loc: string) =>
			(() =>
				Promise.resolve(
					new Response(null, { status: 302, headers: { location: loc } })
				)) as unknown as typeof fetch;
		for (const loc of [
			'https://evil.example/x.webp',
			'https://cdn.trakt.tv/x.webp',
			'http://media.trakt.tv/x.webp',
			'https://media.trakt.tv.evil.example/x',
			'https://media.trakt.tv/x.webp?token=1'
		])
			expect((await fetchImage(URL1, { fetch: redirectTo(loc) })).ok).toBe(false);
		expect((await fetchImage(URL1, { fetch: redirectTo('https://media.trakt.tv/loop') })).ok).toBe(
			false
		);
	});
	it('never calls the network for a URL outside the allowlist', async () => {
		let called = false;
		const out = await fetchImage('https://169.254.169.254/latest/meta-data', {
			fetch: () => ((called = true), Promise.resolve(img()))
		});
		expect(out).toMatchObject({ ok: false, why: 'untrusted host' });
		expect(called).toBe(false);
	});
	it('stops reading a body that passes the cap even when content-length is missing', async () => {
		let pulled = 0;
		const body = new ReadableStream<Uint8Array>({
			pull(c) {
				pulled++;
				c.enqueue(new Uint8Array(400_000));
				if (pulled > 50) c.close();
			}
		});
		const r = new Response(body, { status: 200, headers: { 'content-type': 'image/webp' } });
		expect(await fetchImage(URL1, { fetch: () => Promise.resolve(r) })).toMatchObject({
			ok: false,
			why: 'too large'
		});
		expect(pulled).toBeLessThan(6);
	});
	it('rejects early on an oversized content-length', async () => {
		const r = new Response(new Uint8Array(3000), {
			status: 200,
			headers: { 'content-type': 'image/webp', 'content-length': '9000000' }
		});
		expect(await fetchImage(URL1, { fetch: () => Promise.resolve(r) })).toMatchObject({
			ok: false,
			why: 'too large'
		});
	});
	it('reports the provider status so the caller can back off on 403/429', async () => {
		expect(await fetchImage(URL1, { fetch: f(img('image/webp', 3000, 429)) })).toMatchObject({
			ok: false,
			status: 429
		});
	});
	it.each([
		['404', img('image/webp', 3000, 404)],
		['html', img('text/html')],
		['svg', img('image/svg+xml')],
		['tiny placeholder', img('image/webp', 100)],
		['huge', img('image/webp', 1_200_000)],
		['network error', new Error('boom')]
	])('rejects %s', async (_n, r) => {
		expect((await fetchImage(URL1, { fetch: f(r) })).ok).toBe(false);
	});
});
