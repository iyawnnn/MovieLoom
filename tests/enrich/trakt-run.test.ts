import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import * as s from '../../src/lib/server/db/schema';
import { blobKey, fetchImage } from '../../src/lib/server/enrich/images';
import { enrichTraktFilms } from '../../src/lib/server/enrich/trakt-run';
import type { TraktLookup, TraktMovie } from '../../src/lib/server/enrich/trakt';
import { testDb } from '../helpers/db';

const { db, close } = await testDb();
afterAll(close);

const img = (type = 'image/webp', size = 3000, status = 200) =>
	new Response(new Uint8Array(size), { status, headers: { 'content-type': type } });

describe('fetchImage', () => {
	const f = (r: Response | Error) =>
		(() =>
			r instanceof Error ? Promise.reject(r) : Promise.resolve(r)) as unknown as typeof fetch;
	it('accepts an image', async () => {
		const out = await fetchImage('https://media.trakt.tv/p.webp', { fetch: f(img()) });
		expect(out).toMatchObject({ ok: true, type: 'image/webp' });
	});
	it('follows a redirect only while it stays on https trakt.tv', async () => {
		const hops: string[] = [];
		const fetcher = ((u: string) => {
			hops.push(u);
			return Promise.resolve(
				hops.length === 1
					? new Response(null, {
							status: 302,
							headers: { location: 'https://cdn.trakt.tv/p.webp' }
						})
					: img()
			);
		}) as unknown as typeof fetch;
		expect((await fetchImage('https://media.trakt.tv/p.webp', { fetch: fetcher })).ok).toBe(true);
		expect(hops).toEqual(['https://media.trakt.tv/p.webp', 'https://cdn.trakt.tv/p.webp']);
	});
	it('refuses a redirect to another host, to http, and a redirect loop', async () => {
		const redirectTo = (loc: string) =>
			(() =>
				Promise.resolve(
					new Response(null, { status: 302, headers: { location: loc } })
				)) as unknown as typeof fetch;
		for (const loc of [
			'https://evil.example/x.webp',
			'http://media.trakt.tv/x.webp',
			'https://media.trakt.tv.evil.example/x'
		]) {
			expect(
				(await fetchImage('https://media.trakt.tv/p.webp', { fetch: redirectTo(loc) })).ok
			).toBe(false);
		}
		expect(
			(
				await fetchImage('https://media.trakt.tv/p.webp', {
					fetch: redirectTo('https://media.trakt.tv/loop')
				})
			).ok
		).toBe(false);
	});
	it('stops reading a body that passes the cap even when content-length is missing', async () => {
		let pulled = 0;
		const body = new ReadableStream<Uint8Array>({
			pull(c) {
				pulled++;
				c.enqueue(new Uint8Array(1_000_000));
				if (pulled > 50) c.close();
			}
		});
		const r = new Response(body, { status: 200, headers: { 'content-type': 'image/webp' } });
		const out = await fetchImage('https://media.trakt.tv/p.webp', {
			fetch: () => Promise.resolve(r)
		});
		expect(out).toMatchObject({ ok: false, why: 'too large' });
		expect(pulled).toBeLessThan(15);
	});
	it('rejects early on an oversized content-length', async () => {
		const r = new Response(new Uint8Array(3000), {
			status: 200,
			headers: { 'content-type': 'image/webp', 'content-length': '9000000' }
		});
		expect(
			await fetchImage('https://media.trakt.tv/p.webp', {
				fetch: () => Promise.resolve(r)
			})
		).toMatchObject({ ok: false, why: 'too large' });
	});
	it.each([
		['404', img('image/webp', 3000, 404)],
		['html', img('text/html')],
		['tiny placeholder', img('image/webp', 100)],
		['huge', img('image/webp', 6_000_000)],
		['network error', new Error('boom')]
	])('rejects %s', async (_n, r) => {
		expect((await fetchImage('https://media.trakt.tv/p.webp', { fetch: f(r) })).ok).toBe(false);
	});
	it('builds a key that has no colon from a local film id', () => {
		expect(blobKey('ml:some film', 'poster', 'image/webp')).toBe('art/ml_some_film/poster.webp');
	});
});

const movie = (n: number, over: Partial<TraktMovie> = {}): TraktMovie => ({
	title: `Film ${n}`,
	year: 2000,
	ids: { trakt: n, imdb: `tt000000${n}` },
	images: {
		poster: [`media.trakt.tv/movies/${n}/medium/poster.webp`],
		fanart: [`media.trakt.tv/movies/${n}/medium/fanart.webp`]
	},
	trailer: `https://youtube.com/watch?v=abcdefghi0${n}`,
	certification: 'PG-13',
	...over
});

function rig(
	lookup: (imdb: string) => TraktLookup,
	o: { image?: () => Response; failUpload?: boolean } = {}
) {
	const uploads: string[] = [];
	const deps = {
		trakt: { byImdb: (i: string) => Promise.resolve(lookup(i)) },
		fetch: (() => Promise.resolve((o.image ?? (() => img()))())) as unknown as typeof fetch,
		upload: (key: string) => {
			if (o.failUpload) return Promise.reject(new Error('blob down'));
			uploads.push(key);
			return Promise.resolve();
		},
		now: () => new Date('2026-12-24T00:00:00Z')
	};
	return { deps, uploads };
}

const seed = async (n: number, over: Partial<typeof s.films.$inferInsert> = {}) =>
	db.insert(s.films).values({
		id: `Q${n}`,
		imdbId: `tt000000${n}`,
		titleOriginal: `Film ${n}`,
		year: 2000,
		...over
	});
const target = (n: number) => ({
	id: `Q${n}`,
	imdb: `tt000000${n}`,
	title: `Film ${n}`,
	year: 2000,
	traktId: null
});

beforeEach(async () => {
	for (const t of [s.images, s.trailers, s.matchReview, s.films] as const) await db.delete(t);
});

describe('enrichTraktFilms', () => {
	it('attaches id, both images, cert pointer and a trailer pointer for a verified film', async () => {
		await seed(1);
		const r = rig(() => ({ kind: 'found', movie: movie(1) }));
		const st = await enrichTraktFilms(db, r.deps, [target(1)]);
		const [f] = await db.select().from(s.films).where(eq(s.films.id, 'Q1'));
		expect(f.traktId).toBe(1);
		expect(f.src).toMatchObject({ cert: { source: 'trakt', value: 'PG-13' } });
		expect(r.uploads.sort()).toEqual(['art/Q1/backdrop.webp', 'art/Q1/poster.webp']);
		const imgs = await db.select().from(s.images);
		expect(imgs.map((i) => [i.kind, i.provider, i.blobKey]).sort()).toEqual([
			['backdrop', 'trakt', 'art/Q1/backdrop.webp'],
			['poster', 'trakt', 'art/Q1/poster.webp']
		]);
		const [t] = await db.select().from(s.trailers);
		expect(t).toMatchObject({
			filmId: 'Q1',
			videoId: 'abcdefghi01',
			origin: 'trakt',
			status: 'unverified',
			validatedAt: null
		});
		expect(st).toMatchObject({ attached: 1, posters: 1, backdrops: 1 });
	});

	it('never attaches a record for a different film; it goes to match_review', async () => {
		await seed(1);
		const r = rig(() => ({
			kind: 'found',
			movie: movie(1, { ids: { trakt: 99, imdb: 'tt9999999' } })
		}));
		const st = await enrichTraktFilms(db, r.deps, [target(1)]);
		expect((await db.select().from(s.films))[0].traktId).toBeNull();
		expect(await db.select().from(s.images)).toHaveLength(0);
		expect(r.uploads).toHaveLength(0);
		const rows = await db.select().from(s.matchReview);
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({ filmId: 'Q1', decision: 'pending' });
		expect(st.review).toBe(1);
		await enrichTraktFilms(db, r.deps, [target(1)]); // a rerun does not queue a duplicate
		expect(await db.select().from(s.matchReview)).toHaveLength(1);
	});

	it('does not attach a Trakt id another film already holds', async () => {
		await seed(1, { traktId: 1 });
		await seed(2);
		const r = rig(() => ({
			kind: 'found',
			movie: movie(2, { ids: { trakt: 1, imdb: 'tt0000002' } })
		}));
		const st = await enrichTraktFilms(db, r.deps, [target(2)]);
		expect((await db.select().from(s.films).where(eq(s.films.id, 'Q2')))[0].traktId).toBeNull();
		expect(st.review).toBe(1);
	});

	it('stores only the poster when the backdrop is missing', async () => {
		await seed(1);
		const r = rig(() => ({
			kind: 'found',
			movie: movie(1, { images: { poster: ['media.trakt.tv/p.webp'], fanart: [] } })
		}));
		const st = await enrichTraktFilms(db, r.deps, [target(1)]);
		expect((await db.select().from(s.images)).map((i) => i.kind)).toEqual(['poster']);
		expect(st).toMatchObject({ attached: 1, posters: 1, backdrops: 0, noImage: 1 });
	});

	it('keeps the id but records no image when the download is not an image', async () => {
		await seed(1);
		const r = rig(() => ({ kind: 'found', movie: movie(1) }), { image: () => img('text/html') });
		const st = await enrichTraktFilms(db, r.deps, [target(1)]);
		expect((await db.select().from(s.films))[0].traktId).toBe(1);
		expect(await db.select().from(s.images)).toHaveLength(0);
		expect(st.imageFailed).toBe(2);
	});

	it('records no image row when the blob upload fails', async () => {
		await seed(1);
		const r = rig(() => ({ kind: 'found', movie: movie(1) }), { failUpload: true });
		const st = await enrichTraktFilms(db, r.deps, [target(1)]);
		expect(await db.select().from(s.images)).toHaveLength(0);
		expect(st.imageFailed).toBe(2);
	});

	it('counts a film Trakt does not have', async () => {
		await seed(1);
		const st = await enrichTraktFilms(db, rig(() => ({ kind: 'not_found' })).deps, [target(1)]);
		expect(st.notFound).toBe(1);
	});

	it('stops cleanly on rate limit and leaves the rest untouched', async () => {
		await seed(1);
		await seed(2);
		let n = 0;
		const r = rig(() =>
			n++ === 0 ? { kind: 'found', movie: movie(1) } : { kind: 'rate_limited' }
		);
		const st = await enrichTraktFilms(db, r.deps, [
			target(1),
			target(2),
			{ ...target(2), id: 'Q3' }
		]);
		expect(st).toMatchObject({ attached: 1, stoppedBy: 'rate_limited', processed: 2 });
	});

	it('stops after repeated provider errors', async () => {
		for (const n of [1, 2, 3]) await seed(n);
		const st = await enrichTraktFilms(
			db,
			rig(() => ({ kind: 'error', why: 'HTTP 503' })).deps,
			[1, 2, 3].map(target),
			{ maxErrors: 2 }
		);
		expect(st).toMatchObject({ errors: 2, stoppedBy: 'errors', processed: 2 });
	});
});
