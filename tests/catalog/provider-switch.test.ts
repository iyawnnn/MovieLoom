import { afterAll, afterEach, expect, it } from 'vitest';
import { createArtLookup } from '../../src/lib/server/art/lookup';
import { filmsByIds } from '../../src/lib/server/catalog/by-ids';
import { images } from '../../src/lib/server/db/schema';
import { configureProviders } from '../../src/lib/server/providers';
import { addFilm } from './seed';
import { testDb } from '../helpers/db';

const { db, close } = await testDb();
afterAll(close);
afterEach(() => configureProviders({ tmdb: false }));

const TMDB = 'https://image.tmdb.org/t/p/w500/p.jpg';
const TRAKT = 'https://media.trakt.tv/movies/1/medium/poster.webp';

it('TMDB artwork wins while enabled and disappears (back to Trakt, or none) when switched off', async () => {
	await addFilm(db, 'Q1');
	await addFilm(db, 'Q2');
	await db.insert(images).values([
		{ filmId: 'Q1', kind: 'poster', provider: 'trakt', sourceUrl: TRAKT },
		{ filmId: 'Q1', kind: 'poster', provider: 'tmdb', sourceUrl: TMDB },
		{ filmId: 'Q2', kind: 'poster', provider: 'tmdb', sourceUrl: TMDB }
	]);
	const lookup = createArtLookup(db);
	const posters = async () =>
		(await filmsByIds(db, ['Q1', 'Q2'])).map((f) => [f.id, f.posterUrl]).sort();

	configureProviders({ tmdb: true });
	expect(await lookup('Q1', 'poster')).toBe(TRAKT); // /art is the second source when TMDB's CDN does not answer
	expect(await lookup('Q2', 'poster')).toBe(TMDB);
	expect(await posters()).toEqual([
		['Q1', TMDB],
		['Q2', TMDB]
	]);

	configureProviders({ tmdb: false });
	expect(await lookup('Q1', 'poster')).toBe(TRAKT);
	expect(await lookup('Q2', 'poster')).toBeNull();
	expect(await posters()).toEqual([
		['Q1', '/art/Q1/poster'],
		['Q2', null]
	]);
});
