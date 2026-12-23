import { describe, expect, it } from 'vitest';
import {
	TraktAuthError,
	createTrakt,
	pickImageUrl,
	verifyTraktMovie,
	type TraktMovie
} from '../../src/lib/server/enrich/trakt';

const movie = (over: Partial<TraktMovie> = {}): TraktMovie => ({
	title: 'Himala',
	year: 1982,
	ids: { trakt: 7, imdb: 'tt0083001' },
	images: { poster: ['media.trakt.tv/movies/7/medium/poster.webp'], fanart: [] },
	...over
});
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
	new Response(JSON.stringify(body), { status, headers });

function rig(responses: (() => Response)[]) {
	let t = 0;
	const calls: { url: string; headers: Record<string, string> }[] = [];
	const sleeps: number[] = [];
	const trakt = createTrakt({
		key: 'k',
		gapMs: 650,
		retries: 2,
		now: () => t,
		sleep: (ms) => {
			sleeps.push(ms);
			t += ms;
			return Promise.resolve();
		},
		fetch: ((u: string, i?: RequestInit) => {
			calls.push({ url: String(u), headers: i?.headers as Record<string, string> });
			const next = responses[Math.min(calls.length - 1, responses.length - 1)];
			return Promise.resolve(next());
		}) as typeof fetch
	});
	return { trakt, calls, sleeps };
}

describe('trakt client', () => {
	it('looks a film up by IMDb id with the key and version headers', async () => {
		const r = rig([() => json([{ type: 'movie', movie: movie() }])]);
		const out = await r.trakt.byImdb('tt0083001');
		expect(out).toMatchObject({ kind: 'found', movie: { ids: { trakt: 7 } } });
		expect(r.calls[0].url).toContain('/search/imdb/tt0083001?type=movie&extended=full');
		expect(r.calls[0].headers['trakt-api-key']).toBe('k');
		expect(r.calls[0].headers['trakt-api-version']).toBe('2');
	});

	it('spaces consecutive calls by the gap', async () => {
		const r = rig([() => json([{ movie: movie() }])]);
		await r.trakt.byImdb('tt0083001');
		await r.trakt.byImdb('tt0083001');
		expect(r.sleeps).toEqual([650]);
	});

	it('keeps the gap between calls started at the same moment', async () => {
		const r = rig([() => json([{ movie: movie() }])]);
		await Promise.all([
			r.trakt.byImdb('tt0083001'),
			r.trakt.byImdb('tt0083001'),
			r.trakt.byImdb('tt0083001')
		]);
		expect(r.sleeps.reduce((a, b) => a + b, 0)).toBe(1300); // 3 calls, 2 gaps
	});

	it('honours Retry-After on 429 and then succeeds', async () => {
		const r = rig([() => json({}, 429, { 'retry-after': '3' }), () => json([{ movie: movie() }])]);
		expect((await r.trakt.byImdb('tt0083001')).kind).toBe('found');
		expect(r.sleeps).toContain(3000);
	});

	it('reports rate_limited when 429 persists', async () => {
		const r = rig([() => json({}, 429, { 'retry-after': '1' })]);
		expect((await r.trakt.byImdb('tt0083001')).kind).toBe('rate_limited');
		expect(r.calls).toHaveLength(3);
	});

	it('reports an error when 5xx persists', async () => {
		const r = rig([() => json({}, 503)]);
		expect(await r.trakt.byImdb('tt0083001')).toMatchObject({ kind: 'error' });
		expect(r.calls).toHaveLength(3);
	});

	it('reports not_found for 404 and for an empty result', async () => {
		expect((await rig([() => json({}, 404)]).trakt.byImdb('tt0000001')).kind).toBe('not_found');
		expect((await rig([() => json([])]).trakt.byImdb('tt0000001')).kind).toBe('not_found');
	});

	it('reports an error, not a crash, on malformed JSON', async () => {
		const r = rig([() => new Response('<html>', { status: 200 })]);
		expect(await r.trakt.byImdb('tt0083001')).toMatchObject({ kind: 'error' });
	});

	it('throws on a rejected key so a run stops instead of hammering', async () => {
		const r = rig([() => json({}, 403)]);
		await expect(r.trakt.byImdb('tt0083001')).rejects.toBeInstanceOf(TraktAuthError);
	});

	it('rejects an IMDb id that is not tt + digits', async () => {
		const r = rig([() => json([])]);
		expect((await r.trakt.byImdb('../x')).kind).toBe('error');
		expect(r.calls).toHaveLength(0);
	});
});

describe('trakt identity', () => {
	const film = { imdb: 'tt0083001', title: 'Himala', year: 1982, traktId: null };
	it('accepts when the IMDb ids agree', () => {
		expect(verifyTraktMovie(film, movie()).verdict).toBe('accept');
	});
	it('never accepts a record for another film (IMDb id differs)', () => {
		const other = movie({
			title: 'Himala 2',
			year: 2001,
			ids: { trakt: 9, imdb: 'tt9999999' }
		});
		expect(verifyTraktMovie(film, other).verdict).not.toBe('accept');
	});
	it('sends a same-title same-year record with a conflicting IMDb id to review', () => {
		const clash = movie({ ids: { trakt: 9, imdb: 'tt9999999' } });
		expect(verifyTraktMovie(film, clash).verdict).toBe('review');
	});
	it('does not accept a record without an IMDb id or Trakt id', () => {
		expect(verifyTraktMovie(film, movie({ ids: {} })).verdict).not.toBe('accept');
	});
});

describe('pickImageUrl', () => {
	it('adds https and returns the first poster', () => {
		expect(pickImageUrl(movie(), 'poster')).toBe(
			'https://media.trakt.tv/movies/7/medium/poster.webp'
		);
	});
	it('returns null when the image is missing', () => {
		expect(pickImageUrl(movie(), 'backdrop')).toBeNull();
		expect(pickImageUrl(movie({ images: undefined }), 'poster')).toBeNull();
	});
	it('refuses a host that is not trakt.tv', () => {
		expect(
			pickImageUrl(movie({ images: { poster: ['https://evil.example/p.webp'] } }), 'poster')
		).toBeNull();
		expect(
			pickImageUrl(movie({ images: { poster: ['http://media.trakt.tv/p.webp'] } }), 'poster')
		).toBeNull();
		expect(
			pickImageUrl(
				movie({ images: { poster: ['https://trakt.tv.evil.example/p.webp'] } }),
				'poster'
			)
		).toBeNull();
	});
});
