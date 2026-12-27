import { afterAll, describe, expect, it } from 'vitest';
import { getHomeRows, homeOrder, imageUrl } from '../../src/lib/server/catalog';
import { CATEGORIES, CORE_IDS, SECONDARY_SHOWN } from '../../src/lib/server/discover/categories';
import { testDb } from '../helpers/db';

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
