import { afterAll, describe, expect, it } from 'vitest';
import { getHomeShelves, imageUrl } from '../../src/lib/server/catalog';
import { testDb } from '../helpers/db';
import { BASE, addCanon, addFilm, addImage, addSeries } from './seed';

const { db, close } = await testDb();
afterAll(close);

describe('imageUrl', () => {
	it('builds a public URL, or null without a key or base', () => {
		expect(imageUrl('p/a.jpg', BASE + '/')).toBe(`${BASE}/p/a.jpg`);
		expect(imageUrl(null, BASE)).toBeNull();
		expect(imageUrl('p/a.jpg', undefined)).toBeNull();
	});
});

describe('getHomeShelves', () => {
	it('returns [] for an empty catalog (empty shelves are dropped)', async () => {
		expect(await getHomeShelves(db)).toEqual([]);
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
		await addImage(db, 'Q2', 'poster', 'p/q2.jpg');

		const a = await getHomeShelves(db, { imageBase: BASE });
		const b = await getHomeShelves(db, { imageBase: BASE });
		expect(b).toEqual(a);
		expect(a.length).toBeGreaterThan(2);
		for (const s of a) {
			expect(s.reason.length).toBeGreaterThan(10);
			expect(s.films.length).toBeGreaterThan(0);
			expect(s.films.length).toBeLessThanOrEqual(20);
			for (const f of s.films) {
				expect(['Q100', 'Q101', 'Q102']).not.toContain(f.id);
				expect(f.tier).toBe('A');
			}
		}
		const canonShelf = a.find((s) => s.id === 'canon');
		expect(canonShelf?.films.map((f) => f.id)).toEqual(['Q5']);
		// image-led shelf puts the film with a poster first
		expect(a.find((s) => s.id.startsWith('genre-drama'))?.films[0].posterUrl).toBeNull(); // Q2 is Comedy
		expect(a.find((s) => s.id.startsWith('genre-comedy'))?.films[0].posterUrl).toBe(
			`${BASE}/p/q2.jpg`
		);
	});

	it('shows mature and unrated films only on opt-in', async () => {
		const all = await getHomeShelves(db, { includeMature: true, includeUnrated: true });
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
