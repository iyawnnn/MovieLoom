import { afterAll, describe, expect, it } from 'vitest';
import { getQuickView, getTrailer } from '../../src/lib/server/catalog';
import { filmText } from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { addCredit, addFilm, addImage, addPerson, addTrailer, daysAgo } from './seed';

const { db, close } = await testDb();
afterAll(close);

await addFilm(db, 'Q1', { titleOriginal: 'Plain Film', runtime: 100, synopsis: 'One line.' });
await addFilm(db, 'Q2', { titleOriginal: 'Adult Film', tier: 'C' });
await addFilm(db, 'Q3', { titleOriginal: 'Mature Film', mature: true });
for (const id of ['Q1', 'Q2', 'Q3']) await addTrailer(db, id, 'official', daysAgo(1));
await addImage(db, 'Q3', 'backdrop');
await addImage(db, 'Q1', 'backdrop');
await addPerson(db, 'P1', 'Dana Director');
await addCredit(db, 'Q1', 'P1', 'director', 1);
await db.insert(filmText).values({
	filmId: 'Q1',
	lead: 'A lead sentence from Wikipedia.',
	pageTitle: 'Plain Film',
	pageUrl: 'https://en.wikipedia.org/wiki/Plain_Film'
});

describe('getTrailer', () => {
	it('serves a valid official trailer', async () => {
		expect(await getTrailer(db, 'Q1')).toMatchObject({ videoId: 'v-Q1', status: 'official' });
	});
	it('serves nothing for a tier C film, even with a valid trailer, or an unknown film', async () => {
		expect(await getTrailer(db, 'Q2')).toBeNull();
		expect(await getTrailer(db, 'Q2', { includeMature: true })).toBeNull();
		expect(await getTrailer(db, 'Q404')).toBeNull();
	});
	it('serves a Mature film trailer only to a viewer who opted in', async () => {
		expect(await getTrailer(db, 'Q3')).toBeNull();
		expect(await getTrailer(db, 'Q3', { includeMature: true })).not.toBeNull();
	});
});

describe('getQuickView', () => {
	it('returns verified fields with the Wikipedia lead and its link, never for tier C', async () => {
		const q = await getQuickView(db, 'Q1');
		expect(q).toMatchObject({
			title: 'Plain Film',
			runtime: 100,
			directors: ['Dana Director'],
			synopsis: { source: 'wikipedia', url: 'https://en.wikipedia.org/wiki/Plain_Film' }
		});
		expect(q?.backdropUrl).toBe('/art/Q1/backdrop');
		expect(await getQuickView(db, 'Q2')).toBeNull();
	});
	it('falls back to the catalog description when there is no lead', async () => {
		await addFilm(db, 'Q4', { synopsis: 'Only a catalog line.' });
		expect((await getQuickView(db, 'Q4'))?.synopsis).toEqual({
			text: 'Only a catalog line.',
			source: 'catalog'
		});
	});
	it('withholds Mature artwork unless the viewer opted in', async () => {
		expect((await getQuickView(db, 'Q3'))?.backdropUrl).toBeNull();
		expect((await getQuickView(db, 'Q3', { includeMature: true }))?.backdropUrl).toBe(
			'/art/Q3/backdrop'
		);
	});
});
