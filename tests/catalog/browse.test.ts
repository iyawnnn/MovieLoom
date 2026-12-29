import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { browseFilms, pickTitle } from '../../src/lib/server/catalog';
import { PAGE_SIZE, SORTS } from '../../src/routes/discover/params';
import * as s from '../../src/lib/server/db/schema';
import { configureProviders } from '../../src/lib/server/providers';
import { testDb } from '../helpers/db';
import { addFilm } from './seed';

const { db, close } = await testDb();
afterAll(close);

await addFilm(db, 'Q1', {
	year: 1985,
	genres: ['Drama'],
	countries: ['PH'],
	languages: ['Tagalog']
});
await addFilm(db, 'Q2', {
	year: 1987,
	genres: ['Comedy'],
	countries: ['PH'],
	languages: ['Tagalog']
});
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
		expect(await ids({ language: 'Tagalog' })).toEqual(['Q1', 'Q2']);
		expect(await ids({ year: 1987 })).toEqual(['Q2']);
		expect(await ids({ before: 1987 })).toEqual(['Q1']);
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

describe('filters that read TMDB, and "Pick one for me"', () => {
	const add = async (
		id: string,
		film: Parameters<typeof addFilm>[2],
		tmdb: Partial<typeof s.filmTmdb.$inferInsert>
	) => {
		await addFilm(db, id, { genres: ['Set'], releaseDate: '2010-05-01', year: 2010, ...film });
		await db.insert(s.filmTmdb).values({ filmId: id, tmdbId: Number(id.slice(1)), ...tmdb });
	};
	beforeAll(async () => {
		configureProviders({ tmdb: true });
		await add(
			'Q801',
			{ runtime: 85 },
			{ originalLanguage: 'en', genres: ['War'], voteAverage: 7.96, voteCount: 900 }
		);
		await add(
			'Q802',
			{ runtime: 120, genres: ['Set', 'war film'] },
			{ originalLanguage: 'ko', genres: ['Drama'], voteAverage: 9.5, voteCount: 2 }
		);
		await add(
			'Q803',
			{ runtime: 121, languages: ['Filipino'] },
			{ originalLanguage: 'en', genres: ['Drama'], voteAverage: 7.94, voteCount: 60 }
		);
		await add(
			'Q804',
			{ runtime: 200, languages: ['Filipino', 'English'], releaseDate: '2999-01-01' },
			{ originalLanguage: 'en' }
		);
		await db.insert(s.user).values({ id: 'picker', name: 'P', email: 'p@example.invalid' });
	});
	afterAll(() => configureProviders({ tmdb: false }));
	const set = (o = {}) => ids({ genre: 'Set', sort: 'title', ...o });

	it('takes the original language, not every language spoken, and keeps Filipino films TMDB files under English', async () => {
		expect(await set({ language: 'en' })).toEqual(['Q801', 'Q804']);
		expect(await set({ language: 'tl' })).toEqual(['Q803']);
	});
	it('lets TMDB decide a main genre', async () => {
		expect(await ids({ genre: 'War' })).toEqual(['Q801']);
	});
	it('rates as the card does: one decimal, and nothing from a handful of votes', async () => {
		expect(await set({ rating: 8 })).toEqual(['Q801']);
		expect(await set({ rating: 7 })).toEqual(['Q801', 'Q803']);
	});
	it('puts every running time in one length', async () => {
		expect(await set({ length: 'under-90' })).toEqual(['Q801']);
		expect(await set({ length: '90-120' })).toEqual(['Q802']);
		expect(await set({ length: '120-150' })).toEqual(['Q803']);
		expect(await set({ length: 'over-150' })).toEqual(['Q804']);
	});
	it('leaves out what the viewer watched before the limit, the page and the count', async () => {
		const o = { genre: 'Set', sort: 'title' as const, limit: 2 };
		const all = await browseFilms(db, o);
		await db.insert(s.user).values({ id: 'browser', name: 'B', email: 'b@x.test' });
		await db.insert(s.watchEvents).values({ userId: 'browser', filmId: all.films[0].id });
		const own = await browseFilms(db, { ...o, hideWatchedBy: 'browser' });
		expect(own.total).toBe(all.total - 1);
		expect(own.films).toHaveLength(2);
		expect(own.films[0].id).toBe(all.films[1].id);
		expect((await browseFilms(db, { ...o, hideWatchedBy: 'someone else' })).total).toBe(all.total);
	});
	it('picks inside the filters, never unreleased or watched, and repeats only when nothing else is left', async () => {
		const o = { genre: 'Set', limit: 1 };
		const picks = new Set<string>();
		for (let i = 0; i < 25; i++) picks.add((await pickTitle(db, o))!.id);
		expect([...picks].sort()).toEqual(['Q801', 'Q802', 'Q803']);
		expect((await pickTitle(db, o, ['Q801', 'Q802']))!.id).toBe('Q803');
		// All were picked before: the one picked longest ago.
		expect((await pickTitle(db, o, ['Q803', 'Q801', 'Q802']))!.id).toBe('Q803');
		await db.insert(s.watchEvents).values({ userId: 'picker', filmId: 'Q801' });
		const own = { ...o, hideWatchedBy: 'picker' };
		expect((await pickTitle(db, own, ['Q802']))!.id).toBe('Q803');
		expect(await pickTitle(db, { ...own, length: 'under-90' })).toBeNull();
		expect(await pickTitle(db, { ...o, length: 'over-150' })).toBeNull();
	});
});
