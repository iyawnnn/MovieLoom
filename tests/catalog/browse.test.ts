import { afterAll, describe, expect, it } from 'vitest';
import { browseFilms } from '../../src/lib/server/catalog';
import { PAGE_SIZE, SORTS } from '../../src/routes/discover/params';
import { testDb } from '../helpers/db';
import { addFilm } from './seed';

const { db, close } = await testDb();
afterAll(close);

await addFilm(db, 'Q1', { year: 1985, genres: ['Drama'], countries: ['PH'], languages: ['tl'] });
await addFilm(db, 'Q2', { year: 1987, genres: ['Comedy'], countries: ['PH'], languages: ['tl'] });
await addFilm(db, 'Q3', { year: 1995, genres: ['Drama'], countries: ['FR'], languages: ['fr'] });
await addFilm(db, 'Q4', { year: 1986, tier: 'C' });
await addFilm(db, 'Q5', { year: 1986, mature: true });
await addFilm(db, 'Q6', { year: 1986, tier: 'B' });

const ids = async (o = {}) =>
	(await browseFilms(db, { limit: 20, offset: 0, ...o })).films.map((f) => f.id);

describe('browseFilms', () => {
	it('filters by decade, genre, country and language, with total', async () => {
		expect(await ids({ decade: 1980 })).toEqual(['Q1', 'Q2']);
		expect(await ids({ genre: 'Drama' })).toEqual(['Q1', 'Q3']);
		expect(await ids({ country: 'FR' })).toEqual(['Q3']);
		expect(await ids({ language: 'tl' })).toEqual(['Q1', 'Q2']);
		const r = await browseFilms(db, { limit: 1, offset: 1, genre: 'Drama' });
		expect(r.total).toBe(2);
		expect(r.films.map((f) => f.id)).toEqual(['Q3']);
	});
	it('never shows tier C; hides unrated unless opted in and mature films nothing vouches for', async () => {
		expect(await ids()).toEqual(['Q1', 'Q2', 'Q3']);
		expect(await ids({ includeUnrated: true })).toEqual(['Q1', 'Q2', 'Q3', 'Q6']);
	});
	it('puts the newest first under New Releases, by year when no date is known', async () => {
		expect(await ids({ sort: 'new' })).toEqual(['Q3', 'Q2', 'Q1']);
	});
	it('pages through every film once, in every order, even when the sort values tie', async () => {
		// Not out yet, so that "Upcoming", which lists only those, pages through them as well.
		const all = Array.from({ length: 60 }, (_, i) => `Q${900 + i}`);
		for (const id of all)
			await addFilm(db, id, { year: 2001, releaseDate: '2999-01-01', genres: ['Paging'] });
		for (const [sort] of SORTS) {
			const seen: string[] = [];
			for (let page = 0; page < 3; page++)
				seen.push(
					...(await ids({ genre: 'Paging', sort, limit: PAGE_SIZE, offset: page * PAGE_SIZE }))
				);
			expect(seen).toHaveLength(60);
			expect([...seen].sort()).toEqual(all);
		}
	});
});
