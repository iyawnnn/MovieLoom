import { afterAll, describe, expect, it } from 'vitest';
import { getHomeShelves, imageUrl } from '../../src/lib/server/catalog';
import { testDb } from '../helpers/db';
import { addCanon, addFilm, addImage, addSeries } from './seed';

const { db, close } = await testDb();
afterAll(close);

describe('imageUrl', () => {
	it('builds the same-origin art path, or null when the film has no stored source', () => {
		expect(imageUrl('Q1', 'poster', 7)).toBe('/art/Q1/poster');
		expect(imageUrl('Q1', 'backdrop', 7)).toBe('/art/Q1/backdrop');
		expect(imageUrl('Q1', 'poster', null)).toBeNull();
		expect(imageUrl('Q1', 'poster', undefined)).toBeNull();
	});
});

describe('getHomeShelves', () => {
	it('returns [] for an empty catalog (empty shelves are dropped)', async () => {
		expect(await getHomeShelves(db)).toEqual([]);
	});

	it('titles a genre shelf with the display label, not the raw Wikidata label', async () => {
		for (let i = 1; i <= 3; i++)
			await addFilm(db, `W${i}`, { titleOriginal: `Wd ${i}`, genres: ['science fiction film'] });
		const shelf = (await getHomeShelves(db)).find((s) => s.id === 'genre-science-fiction-film');
		expect(shelf?.title).toBe('Science fiction');
		expect(shelf?.reason).toContain('tagged Science fiction');
	});

	it('derives every shelf from data with a reason, deterministically', async () => {
		for (let i = 1; i <= 30; i++) {
			await addFilm(db, `Q${i}`, { year: 1980 + (i % 3), genres: i % 2 ? ['Drama'] : ['Comedy'] });
		}
		await addFilm(db, 'Q100', { tier: 'C', year: 1981, genres: ['Drama'] });
		await addFilm(db, 'Q101', { mature: true, year: 1981, genres: ['Drama'] });
		await addFilm(db, 'Q102', { tier: 'B', year: 1981, genres: ['Drama'] });
		await addCanon(db, 'Q5');
		await addCanon(db, 'Q101');
		await addImage(db, 'Q2', 'poster');

		const a = await getHomeShelves(db);
		const b = await getHomeShelves(db);
		expect(b).toEqual(a);
		expect(a.length).toBeGreaterThan(2);
		for (const s of a) {
			expect(s.reason.length).toBeGreaterThan(10);
			expect(s.films.length).toBeGreaterThan(0);
			expect(s.films.length).toBeLessThanOrEqual(20);
			for (const f of s.films) {
				// Q101 is mature but on a canon list, so it is vouched for; tier B and C never show here.
				expect(['Q100', 'Q102']).not.toContain(f.id);
				expect(f.tier).toBe('A');
			}
		}
		const canonShelf = a.find((s) => s.id === 'canon');
		// Q101 is canon-listed and mature: vouched for, so it shows by default with its Mature badge.
		expect(canonShelf?.films.map((f) => f.id).sort()).toEqual(['Q101', 'Q5']);
		// image-led shelf puts the film with a poster first
		expect(a.find((s) => s.id.startsWith('genre-drama'))?.films[0].posterUrl).toBeNull(); // Q2 is Comedy
		expect(a.find((s) => s.id.startsWith('genre-comedy'))?.films[0].posterUrl).toBe(
			'/art/Q2/poster'
		);
	});

	it('shows a vouched-for mature film by default and unrated films only on opt-in', async () => {
		const all = await getHomeShelves(db, { includeUnrated: true });
		const flat = all.flatMap((s) => s.films.map((f) => f.id));
		expect(flat).toContain('Q101');
		expect(flat).toContain('Q102');
		expect(flat).not.toContain('Q100');
		expect(all.find((s) => s.id === 'canon')?.films.map((f) => f.id)).toContain('Q101');
	});

	it('adds a series shelf in verified order, only from verified members', async () => {
		await addSeries(db, 'S1', 'Series One', [
			{ filmId: 'Q9', ordinal: 2 },
			{ filmId: 'Q8', ordinal: 1 },
			{ filmId: 'Q7' }
		]);
		const s = (await getHomeShelves(db)).find((x) => x.id === 'series-s1');
		expect(s?.films.map((f) => f.id)).toEqual(['Q8', 'Q9']);
	});
});
