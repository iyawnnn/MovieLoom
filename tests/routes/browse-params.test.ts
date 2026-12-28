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
	const parse = (q: string, fixed?: 'film' | 'show') => parseBrowse(new URLSearchParams(q), fixed);
	it('parses query params defensively', () => {
		expect(parse('genre=Drama&year=1980s&sort=bogus&page=-3')).toMatchObject({
			scope: 'film',
			genre: 'Drama',
			decade: 1980,
			sort: undefined,
			page: 1
		});
		expect(parse('year=2024')).toMatchObject({ year: 2024, decade: undefined });
		for (const bad of ['year=abc', 'year=99999', 'year=0001', 'rating=11', 'rating=x', 'page=x'])
			expect(parse(bad)).toMatchObject({ year: undefined, rating: undefined, page: 1 });
		expect(parse('page=4').page).toBe(4);
		expect(parse('category=top-rated&sort=new&page=2')).toMatchObject({
			category: 'top-rated',
			sort: 'new',
			page: 2
		});
	});
	it('shows films unless asked for shows, with the lengths and orders of that kind', () => {
		expect(parse('type=all').scope).toBe('film');
		expect(parse('type=tv&length=mini&sort=seasons')).toMatchObject({
			scope: 'show',
			length: 'mini',
			sort: 'seasons'
		});
		expect(parse('length=mini&sort=seasons')).toMatchObject({ length: undefined, sort: undefined });
		expect(parse('type=movies', 'show').scope).toBe('show');
	});
	it('reads the filters of older links', () => {
		expect(parse('genre=drama film').genre).toBe('Drama');
		expect(parse('genre=animated film').genre).toBe('Animation');
		expect(parse('genre=wuxia film').genre).toBe('wuxia film');
		expect(parse('decade=1990').decade).toBe(1990);
		expect(parse('country=Philippines').country).toBe('Philippines');
		expect(parse('year=1960s').decade).toBe(1960);
	});
	it('reads everything before 1970 as one choice, and no other such year', () => {
		expect(parse('year=before-1970')).toMatchObject({
			before: 1970,
			year: undefined,
			decade: undefined
		});
		expect(parse('year=before-1980').before).toBeUndefined();
		expect(parse('year=1990s').before).toBeUndefined();
	});
	it('offers only filter values present in visible films', async () => {
		const f = await facets(db, 'film');
		expect(f.genres).toEqual(['Action', 'Drama']);
		expect(f.years).toEqual([2003, 1985]);
		expect(f.languages).toEqual([{ value: 'tl', label: 'Filipino / Tagalog' }]);
		expect(f.rated).toBe(false); // no scores while TMDB is off
	});
});
