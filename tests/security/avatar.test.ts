import { describe, expect, it, vi } from 'vitest';
import { fetchProfileImage, parseAvatarSource } from '../../src/lib/server/avatar';

const GOOD = 'https://lh3.googleusercontent.com/a/ACg8ocJxYz-_0=s96-c';

describe('parseAvatarSource', () => {
	it('accepts a Google avatar URL, including the = size suffix', () => {
		expect(parseAvatarSource(GOOD)?.href).toBe(GOOD);
		expect(
			parseAvatarSource('https://lh5.googleusercontent.com/a-/AOh14/photo.jpg')
		).not.toBeNull();
	});
	it.each([
		null,
		'',
		'not a url',
		'http://lh3.googleusercontent.com/a/x',
		'https://googleusercontent.com/a/x',
		'https://lh3.googleusercontent.com.evil.example/a/x',
		'https://evil.example/lh3.googleusercontent.com/a/x',
		'https://user:pw@lh3.googleusercontent.com/a/x',
		'https://lh3.googleusercontent.com:8443/a/x',
		'https://lh3.googleusercontent.com/a/x?download=1',
		'https://lh3.googleusercontent.com/a/x#f',
		'https://lh3.googleusercontent.com/a b',
		'https://127.0.0.1/a/x',
		'javascript:alert(1)'
	])('refuses %s', (u) => expect(parseAvatarSource(u)).toBeNull());
});

const png = (n = 4000) =>
	new Response(new Uint8Array(n), { headers: { 'content-type': 'image/png' } });

describe('fetchProfileImage', () => {
	it('returns the bytes and type of a Google picture, without a referrer or redirects', async () => {
		const f = vi.fn(() => Promise.resolve(png()));
		const r = await fetchProfileImage(GOOD, { fetch: f });
		expect(r).toMatchObject({ ok: true, type: 'image/png' });
		expect(f).toHaveBeenCalledWith(
			GOOD,
			expect.objectContaining({ redirect: 'error', referrerPolicy: 'no-referrer' })
		);
	});
	it('never calls out for a URL off the allowlist', async () => {
		const f = vi.fn();
		expect(await fetchProfileImage('https://evil.example/a.png', { fetch: f })).toEqual({
			ok: false
		});
		expect(f).not.toHaveBeenCalled();
	});
	it.each([
		['an error status', () => new Response('no', { status: 403 })],
		['an HTML page', () => new Response('<html>', { headers: { 'content-type': 'text/html' } })],
		['an oversized image', () => png(400_000)],
		['an empty body', () => png(0)]
	])('refuses %s', async (_n, make) => {
		expect(await fetchProfileImage(GOOD, { fetch: () => Promise.resolve(make()) })).toEqual({
			ok: false
		});
	});
	it('treats a network failure as no picture', async () => {
		const f = (() => Promise.reject(new Error('down'))) as unknown as typeof fetch;
		expect(await fetchProfileImage(GOOD, { fetch: f })).toEqual({ ok: false });
	});
});

describe('avatar address', () => {
	it('is versioned per picture, so two accounts never share a cached address', async () => {
		const { avatarHref, avatarVersion } = await import('../../src/lib/server/avatar');
		const a = 'https://lh3.googleusercontent.com/a/AAA=s96-c';
		const b = 'https://lh3.googleusercontent.com/a/BBB=s96-c';
		expect(avatarHref(a)).toBe(`/avatar?v=${avatarVersion(a)}`);
		expect(avatarHref(a)).not.toBe(avatarHref(b));
		expect(avatarHref('https://evil.example/x.png')).toBeNull();
		expect(avatarHref(null)).toBeNull();
	});
});
