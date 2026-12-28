// "See all" and the watched exclusion: a category page is the home row continued, and one viewer's history changes only their own.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { browseFilms, getHomeRows } from '../../src/lib/server/catalog';
import { searchAll } from '../../src/lib/server/catalog/search';
import { CORE_IDS, findCategory } from '../../src/lib/server/discover/categories';
import { discoverList, filmTmdb, user, watchEvents } from '../../src/lib/server/db/schema';
import { markWatched, undoWatched } from '../../src/lib/server/library';
import { configureProviders } from '../../src/lib/server/providers';
import { PAGE_SIZE } from '../../src/routes/discover/params';
import { testDb } from '../helpers/db';
import { addFilm } from './seed';

const { db, close } = await testDb();
afterAll(async () => {
	configureProviders({ tmdb: false });
	await close();
});

const N = 30;
const pad = (i: number) => String(i).padStart(2, '0');
beforeAll(async () => {
	configureProviders({ tmdb: true });
	await db.insert(user).values([
		{ id: 'u', name: 'U', email: 'u@x.test' },
		{ id: 'v', name: 'V', email: 'v@x.test' }
	]);
	// T01 is the best rated and first in trending, T30 the last.
	for (let i = 1; i <= N; i++) {
		const id = `T${pad(i)}`;
		await addFilm(db, id, { titleOriginal: `Zorro ${pad(i)}`, year: 2000, genres: ['Drama'] });
		await db.insert(filmTmdb).values({
			filmId: id,
			tmdbId: i,
			voteAverage: 9 - i * 0.04,
			voteCount: 5000,
			popularity: 50 - i,
			genres: ['Science Fiction']
		});
		await db.insert(discoverList).values({ list: 'trending', filmId: id, rank: i });
	}
});

const top = () => findCategory('top-rated')!;
const themed = () => findCategory('beyond-reality')!;
const all = async (hideWatchedBy?: string, category = top) => {
	const pages = [];
	for (let p = 0; p < 2; p++)
		pages.push(
			await browseFilms(db, {
				category: category(),
				hideWatchedBy,
				limit: PAGE_SIZE,
				offset: p * PAGE_SIZE
			})
		);
	return { total: pages[0].total, pages: pages.map((p) => p.films.map((f) => f.id)) };
};
const row = async (id: string, hideWatchedBy?: string) =>
	(await getHomeRows(db, { hideWatchedBy }, [id], 0, 1)).shelves[0];

describe('category pages', () => {
	it('continue the home row in the same order, 25 to a page, each film once', async () => {
		const shelf = await row('top-rated');
		const { total, pages } = await all();
		expect(shelf.more).toBe('/discover?category=top-rated&type=movies');
		expect(total).toBe(N);
		expect(pages.map((p) => p.length)).toEqual([25, 5]);
		expect(pages[0].slice(0, shelf.films.length)).toEqual(shelf.films.map((f) => f.id));
		expect(new Set(pages.flat()).size).toBe(N);
	});

	it('offer no "See all" when the row already shows everything', async () => {
		await db
			.insert(watchEvents)
			.values(Array.from({ length: 10 }, (_, i) => ({ userId: 'v', filmId: `T${pad(i + 1)}` })));
		const shelf = await row('beyond-reality', 'v');
		expect(shelf.films).toHaveLength(20);
		expect(shelf.more).toBeUndefined();
		await db.delete(watchEvents);
	});

	it('take another sort and filters on top of the category', async () => {
		const r = await browseFilms(db, { category: top(), sort: 'title', decade: 2000, limit: 2 });
		expect(r.films.map((f) => f.id)).toEqual(['T01', 'T02']);
		expect((await browseFilms(db, { category: top(), decade: 1990 })).total).toBe(0);
	});
});

describe('watched films', () => {
	it('leave recommendation rows and their pages before the cut, for that viewer only, and return when unmarked', async () => {
		const { eventId } = await markWatched(db, 'u', 'T01');
		const mine = await all('u', themed);
		expect(mine.total).toBe(N - 1);
		expect(mine.pages.map((p) => p.length)).toEqual([25, 4]);
		expect(mine.pages.flat()).not.toContain('T01');
		const shelf = await row('beyond-reality', 'u');
		expect(shelf.films).toHaveLength(20); // the place is filled by the next film
		expect(shelf.films[0].id).toBe('T02');
		expect((await all('v', themed)).pages[0][0]).toBe('T01');
		expect((await all(undefined, themed)).pages[0][0]).toBe('T01');

		// Everywhere else the film stays.
		expect((await browseFilms(db, {})).films.map((f) => f.id)).toContain('T01');
		expect((await searchAll(db, 'zorro 01')).films.map((f) => f.id)).toContain('T01');

		await undoWatched(db, 'u', eventId, { restoreWatchlist: false });
		expect((await all('u', themed)).pages[0][0]).toBe('T01');
	});

	it('stay in every chart and its page, in the same places', async () => {
		for (const id of ['trending', 'top-rated']) {
			const guest = await row(id);
			await markWatched(db, 'u', guest.films[1].id);
			expect(await row(id, 'u')).toEqual(guest);
			const page = (hideWatchedBy?: string) =>
				browseFilms(db, { category: findCategory(id), hideWatchedBy, limit: PAGE_SIZE });
			expect(await page('u')).toEqual(await page());
		}
		expect(CORE_IDS).toEqual(['trending', 'new-releases', 'top-rated', 'upcoming']);
	});
});

describe('Browse sorts', () => {
	it('rank by reliable ratings, real dates and popularity', async () => {
		const add = async (id: string, n: number, o: object, date: string | null = null) => {
			await addFilm(db, id, {
				year: date ? +date.slice(0, 4) : 1999,
				genres: ['Sort'],
				releaseDate: date
			});
			await db.insert(filmTmdb).values({ filmId: id, tmdbId: n, ...o });
		};
		await add('S1', 901, { voteAverage: 10, voteCount: 3, popularity: 1 }, '2001-01-01');
		await add('S2', 902, { voteAverage: 8, voteCount: 9000, popularity: 30 }, '2005-01-01');
		await add('S3', 903, { voteAverage: 6, voteCount: 4000, popularity: 90 }, '2010-06-01');
		await add('S4', 904, { voteCount: 0, popularity: 5 }, '2999-01-01');
		const by = async (sort?: 'popular' | 'new' | 'top' | 'upcoming') =>
			(await browseFilms(db, { genre: 'Sort', sort })).films.map((f) => f.id);
		expect((await by('top')).slice(0, 2)).toEqual(['S2', 'S3']);
		expect(await by('new')).toEqual(['S3', 'S2', 'S1', 'S4']);
		expect(await by('upcoming')).toEqual(['S4']);
		expect((await by()).slice(0, 2).sort()).toEqual(['S2', 'S3']);
		expect(await by()).toHaveLength(4); // Popular still reaches everything
	});
});
