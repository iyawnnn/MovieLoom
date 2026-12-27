import { afterAll, describe, expect, it } from 'vitest';
import { parseBrowse } from '../../src/routes/discover/params';
import { facets } from '../../src/routes/discover/facets.server';
import { testDb } from '../helpers/db';
import { addFilm } from '../catalog/seed';

const { db, close } = await testDb();
afterAll(close);
await addFilm(db, 'Q1', {
	year: 1985,
	genres: ['Action', 'Drama'],
	countries: ['Philippines'],
	languages: ['Tagalog']
});
await addFilm(db, 'Q2', {
	year: 2003,
	genres: ['Drama'],
	countries: ['Japan'],
	languages: ['Japanese']
});
await addFilm(db, 'Q3', { year: 1989, tier: 'C', genres: ['Secret'] });

describe('browse params', () => {
	it('parses query params defensively', () => {
		const p = parseBrowse(new URLSearchParams('genre=Drama&decade=1980&sort=bogus&page=-3'));
		expect(p).toMatchObject({ genre: 'Drama', decade: 1980, sort: undefined, page: 1 });
		expect(parseBrowse(new URLSearchParams('decade=abc&page=x')).decade).toBeUndefined();
		expect(parseBrowse(new URLSearchParams('page=4')).page).toBe(4);
		expect(parseBrowse(new URLSearchParams('category=top-rated&sort=new&page=2'))).toMatchObject({
			category: 'top-rated',
			sort: 'new',
			page: 2
		});
	});
	it('offers only filter values present in visible films', async () => {
		const f = await facets(db, {});
		expect(f.genres).toEqual(['Drama', 'Action']); // most used first
		expect(f.decades).toEqual([1980, 2000]);
		expect(f.countries).toEqual(['Japan', 'Philippines']);
		expect(f.languages).toEqual(['Japanese', 'Tagalog']);
	});
});
