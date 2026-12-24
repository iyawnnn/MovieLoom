import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import * as s from '../../src/lib/server/db/schema';
import { enrichTraktFilms } from '../../src/lib/server/enrich/trakt-run';
import type { TraktLookup, TraktMovie } from '../../src/lib/server/enrich/trakt';
import { testDb } from '../helpers/db';

const { db, close } = await testDb();
afterAll(close);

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

// Image bytes are never fetched here (docs/ARTWORK.md): any network call other than Trakt's lookup fails the test.
function rig(lookup: (imdb: string) => TraktLookup) {
	const deps = {
		trakt: { byImdb: (i: string) => Promise.resolve(lookup(i)) },
		now: () => new Date('2026-12-24T00:00:00Z')
	};
	return { deps };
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
	it('attaches id, both image references, cert pointer and a trailer pointer for a verified film', async () => {
		await seed(1);
		const r = rig(() => ({ kind: 'found', movie: movie(1) }));
		const st = await enrichTraktFilms(db, r.deps, [target(1)]);
		const [f] = await db.select().from(s.films).where(eq(s.films.id, 'Q1'));
		expect(f.traktId).toBe(1);
		expect(f.src).toMatchObject({ cert: { source: 'trakt', value: 'PG-13' } });
		const imgs = await db.select().from(s.images);
		expect(imgs.map((i) => [i.kind, i.provider, i.sourceUrl, i.blobKey]).sort()).toEqual([
			['backdrop', 'trakt', 'https://media.trakt.tv/movies/1/medium/fanart.webp', null],
			['poster', 'trakt', 'https://media.trakt.tv/movies/1/medium/poster.webp', null]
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

	it('keeps the id but stores no reference when the image host is not allowlisted', async () => {
		await seed(1);
		const r = rig(() => ({
			kind: 'found',
			movie: movie(1, { images: { poster: ['evil.example/p.webp'], fanart: [] } })
		}));
		const st = await enrichTraktFilms(db, r.deps, [target(1)]);
		expect((await db.select().from(s.films))[0].traktId).toBe(1);
		expect(await db.select().from(s.images)).toHaveLength(0);
		expect(st.posters).toBe(0);
	});

	it('does not touch an image reference that already exists (a rerun adds nothing)', async () => {
		await seed(1);
		const r = rig(() => ({ kind: 'found', movie: movie(1) }));
		await enrichTraktFilms(db, r.deps, [target(1)]);
		const st = await enrichTraktFilms(db, r.deps, [target(1)]);
		expect(st).toMatchObject({ posters: 0, backdrops: 0 });
		expect(await db.select().from(s.images)).toHaveLength(2);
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
