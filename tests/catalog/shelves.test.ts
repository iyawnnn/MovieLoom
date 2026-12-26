import { afterAll, describe, expect, it } from 'vitest';
import { getHomeRows, getHomeShelves, homeOrder, imageUrl } from '../../src/lib/server/catalog';
import { CATEGORIES, CORE_IDS, SECONDARY_SHOWN } from '../../src/lib/server/discover/categories';
import { testDb } from '../helpers/db';
import { addCanon, addFilm, addImage, addSeries } from './seed';

const { db, close } = await testDb();
afterAll(close);

describe('imageUrl', () => {
	it('uses TMDB images directly, serves every other source from /art, and is null without a source', () => {
		const trakt = 'https://media.trakt.tv/movies/1/medium/poster.webp';
		const tmdb = 'https://image.tmdb.org/t/p/w500/p.jpg';
		expect(imageUrl('Q1', 'poster', tmdb)).toBe(tmdb);
		expect(imageUrl('Q1', 'poster', 'https://image.tmdb.org.evil.test/p.jpg')).toBe(
			'/art/Q1/poster'
		);
		expect(imageUrl('Q1', 'poster', trakt)).toBe('/art/Q1/poster');
		expect(imageUrl('Q1', 'backdrop', trakt)).toBe('/art/Q1/backdrop');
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

describe('the home plan', () => {
	const SECONDARY = CATEGORIES.filter((c) => !CORE_IDS.includes(c.id)).map((c) => c.id);

	it('opens with trending, new and top rated, closes with coming soon, and shows only some of the others', () => {
		const order = homeOrder(null, '2026-12-27');
		expect(order.slice(0, 3)).toEqual(['trending', 'new-releases', 'top-rated']);
		expect(order.at(-1)).toBe('upcoming');
		expect(order).toHaveLength(4 + SECONDARY_SHOWN);
		expect(SECONDARY.length).toBeGreaterThan(SECONDARY_SHOWN);
		expect(new Set(order).size).toBe(order.length);
	});

	it('is the same all day for a visitor and rotates from one day to the next', () => {
		expect(homeOrder(null, '2026-12-27')).toEqual(homeOrder(null, '2026-12-27'));
		const days = ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'];
		expect(new Set(days.map((d) => homeOrder(null, d).join())).size).toBeGreaterThan(1);
	});

	it('leads with what the viewer likes: a horror and thriller fan sees grounded horror every day', () => {
		const fan = new Map([
			['genre:horror', 9],
			['genre:thriller', 6]
		]);
		for (const d of ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30'])
			expect(homeOrder(fan, d)).toContain('horror-realistic');
	});

	it('loads rows by id, skipping unknown ids, and says where the next page starts', async () => {
		const page = await getHomeRows(db, {}, ['nope', 'top-rated', 'trending'], 0, 1);
		expect(page.shelves).toEqual([]); // an empty catalog has no row to show
		expect(page.next).toBe(1);
		expect((await getHomeRows(db, {}, ['top-rated'], 0, 4)).next).toBeNull();
	});
});
