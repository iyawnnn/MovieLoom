import { afterAll, afterEach, expect, it } from 'vitest';
import { getHeroDetails } from '../../src/lib/server/catalog/hero';
import { images, trailers } from '../../src/lib/server/db/schema';
import { configureProviders } from '../../src/lib/server/providers';
import { testDb } from '../helpers/db';
import { addFilm } from './seed';

const { db, close } = await testDb();
afterAll(close);
afterEach(() => configureProviders({ tmdb: false }));

const LOGO = 'https://image.tmdb.org/t/p/w500/logo.png';

it('gives a clipped overview, title artwork only while TMDB is on, and a trailer only when verified and fresh', async () => {
	await addFilm(db, 'Q1', { synopsis: 'x'.repeat(600) });
	await addFilm(db, 'Q2', { synopsis: null });
	await addFilm(db, 'Q3', { synopsis: null });
	await db.insert(images).values({ filmId: 'Q1', kind: 'logo', provider: 'tmdb', sourceUrl: LOGO });
	const old = new Date(Date.now() - 400 * 86_400_000);
	await db.insert(trailers).values([
		{
			filmId: 'Q1',
			videoId: 'aaaaaaaaaaa',
			status: 'official',
			validatedAt: new Date(),
			origin: 'trakt'
		},
		{
			filmId: 'Q2',
			videoId: 'bbbbbbbbbbb',
			status: 'unverified',
			validatedAt: new Date(),
			origin: 'trakt'
		},
		{ filmId: 'Q3', videoId: 'ccccccccccc', status: 'official', validatedAt: old, origin: 'trakt' }
	]);

	configureProviders({ tmdb: true });
	const on = await getHeroDetails(db, ['Q1', 'Q2', 'Q3']);
	expect(on.Q1.overview!.length).toBeLessThan(300);
	expect(on.Q1.overview!.endsWith('…')).toBe(true);
	expect(on.Q1).toMatchObject({ logoUrl: LOGO, hasTrailer: true });
	expect(on.Q2).toEqual({ overview: null, logoUrl: null, hasTrailer: false });
	expect(on.Q3.hasTrailer).toBe(false);

	configureProviders({ tmdb: false });
	expect((await getHeroDetails(db, ['Q1'])).Q1.logoUrl).toBeNull();
	expect(await getHeroDetails(db, [])).toEqual({});
});
