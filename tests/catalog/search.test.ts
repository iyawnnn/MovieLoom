import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { parseQuery, searchAll, searchFacets, searchFilms } from '../../src/lib/server/catalog';
import { configureProviders } from '../../src/lib/server/providers';
import { testDb } from '../helpers/db';
import { addCredit, addFilm, addPerson } from './seed';
import { filmTmdb, people, series, seriesMembers } from '../../src/lib/server/db/schema';

const { db, close } = await testDb();
afterAll(close);

const popular = (n: number) => ({ src: { sitelinks: { value: n } } });
await addFilm(db, 'Q1', { titleOriginal: 'Amélie', searchText: 'amelie', titleEn: 'Amelie' });
await addFilm(db, 'Q2', { titleOriginal: 'Himala', searchText: 'himala', year: 1982 });
await addFilm(db, 'Q3', { titleOriginal: 'Himala', searchText: 'himala', year: 2010 });
await addFilm(db, 'Q4', { titleOriginal: 'Adult Himala', searchText: 'adult himala', tier: 'C' });
await addFilm(db, 'Q5', {
	titleOriginal: 'Mature Himala',
	searchText: 'mature himala',
	mature: true
});
await addFilm(db, 'Q6', {
	titleOriginal: 'Unrated Himala',
	searchText: 'unrated himala',
	tier: 'B'
});
await addFilm(db, 'Q7', { titleOriginal: 'Zebra Tale', searchText: 'zebra tale' });
await addFilm(db, 'Q8', {
	titleOriginal: '기생충',
	titleEn: 'Parasite',
	altTitles: ['Gisaengchung'],
	searchText: 'parasite gisaengchung',
	mature: true,
	year: 2019
});
await addFilm(db, 'Q9', {
	titleOriginal: 'The Prestige Hour',
	searchText: 'the prestige hour',
	year: 2001,
	...popular(2)
});
await addFilm(db, 'Q10', {
	titleOriginal: 'The Prestige',
	searchText: 'the prestige',
	year: 2006,
	...popular(90)
});
await addFilm(db, 'Q11', { titleOriginal: 'Dune', searchText: 'dune', year: 1984 });
await addFilm(db, 'Q12', { titleOriginal: 'Dune', searchText: 'dune', year: 2021 });
await addPerson(db, 'P1', 'Agnès Varda');
await addCredit(db, 'Q7', 'P1', 'director');
await addPerson(db, 'P2', 'Ana Cardoza');
await addCredit(db, 'Q2', 'P2', 'cast');
await addFilm(db, 'Q13', { titleOriginal: 'Space Epic', searchText: 'space epic' });
await db.insert(series).values({ id: 'S1', name: 'Space Epic Saga' });
await db.insert(seriesMembers).values({ seriesId: 'S1', filmId: 'Q13' });

const ids = async (q: string, o = {}) => (await searchFilms(db, q, o)).map((f) => f.id);

describe('parseQuery', () => {
	it('normalises, separates a year and drops edge filler words', () => {
		expect(parseQuery('Dune (1984)')).toMatchObject({ key: 'dune', year: 1984 });
		expect(parseQuery('the Prestige movie')?.key).toBe('the prestige');
		expect(parseQuery('the prestige')?.keyBare).toBe('prestige');
		expect(parseQuery('Amélie')?.key).toBe('amelie');
	});
	it('keeps a number-only query as a title and rejects too-short ones', () => {
		expect(parseQuery('1982')).toMatchObject({ key: '1982', year: null });
		expect(parseQuery('a')).toBeNull();
		expect(parseQuery('')).toBeNull();
	});
});

describe('searchFilms', () => {
	it('is accent-insensitive in both directions', async () => {
		expect(await ids('amelie')).toEqual(['Q1']);
		expect(await ids('Amélie')).toEqual(['Q1']);
	});
	it('ranks an exact title above longer titles that contain it', async () => {
		const r = await ids('prestige');
		expect(r[0]).toBe('Q10');
		expect(r).toContain('Q9');
	});
	it('finds a film by its English or alternative title when the original is another script', async () => {
		expect(await ids('parasite')).toEqual(['Q8']);
		expect(await ids('Gisaengchung')).toEqual(['Q8']);
		// Hangul and kana keys work on Neon (en_US.UTF-8, checked); PGlite's C locale does not treat them as letters.
	});
	it('shows the English title as the title and keeps the original as a second title', async () => {
		const [hit] = await searchFilms(db, 'parasite');
		expect(hit.title).toBe('Parasite'); // not 기생충
		expect(hit.titleOriginal).toBe('기생충');
		// A film whose English title is its own (or missing) shows no second title.
		const [same] = await searchFilms(db, 'zebra tale');
		expect(same.title).toBe('Zebra Tale');
		expect(same.titleOriginal).toBeNull();
	});
	it('matches partial titles by word starts', async () => {
		expect((await ids('prest ho'))[0]).toBe('Q9');
		expect((await ids('zeb'))[0]).toBe('Q7');
	});
	it('tolerates a typo by edit distance, not loose overlap', async () => {
		expect(await ids('himla')).toContain('Q2');
		expect((await ids('the prestidge'))[0]).toBe('Q10');
		expect(await ids('zxqv nonexistent picture')).toEqual([]);
		expect(await ids('the last tale of mars colony')).toEqual([]);
	});
	it('finds films by director or cast name and reports the person', async () => {
		expect(await ids('agnes varda')).toEqual(['Q7']);
		const r = await searchAll(db, 'ana cardoza');
		expect(r.people.map((p) => p.name)).toEqual(['Ana Cardoza']);
		expect(r.films.map((f) => f.id)).toEqual(['Q2']);
		expect(r.films[0].match).toBe('person');
	});
	it('uses a year hint to separate same-title films', async () => {
		expect((await ids('dune 1984'))[0]).toBe('Q11');
		expect((await ids('dune 2021'))[0]).toBe('Q12');
		expect(await ids('dune 1984')).toContain('Q12');
		expect((await ids('himala 1982'))[0]).toBe('Q2');
		expect(await ids('himala 1982')).toContain('Q3');
	});
	it('never returns tier C', async () => {
		expect(await ids('himala', { includeMature: true })).not.toContain('Q4');
	});
	it('finds a Mature film by name without the setting, and marks it', async () => {
		const r = await searchFilms(db, 'mature himala');
		expect(r[0].id).toBe('Q5');
		expect(r[0].mature).toBe(true);
	});
	it('reaches tier B films (search and direct link only)', async () => {
		expect(await ids('himala')).toContain('Q6');
	});
	it('finds a title inside a sentence, but not a short title', async () => {
		expect(await ids('a scary movie called Zebra Tale please')).toContain('Q7');
		expect(await ids('is there any dune in here')).not.toContain('Q11');
	});
	it('returns [] for empty and one-letter queries', async () => {
		expect(await ids('')).toEqual([]);
		expect(await ids('a')).toEqual([]);
	});
	it('treats injection-looking input as plain text', async () => {
		for (const q of [
			"'; DROP TABLE films; --",
			'%',
			'_%_',
			'a\\',
			'" OR 1=1 --',
			'(((',
			'x'.repeat(5000)
		]) {
			await expect(searchFilms(db, q)).resolves.toBeInstanceOf(Array);
		}
		expect(await ids('himala')).toContain('Q2');
	});
	it('paginates with limit and offset', async () => {
		const all = await ids('himala');
		expect(await ids('himala', { limit: 1, offset: 1 })).toEqual([all[1]]);
	});
});

describe('searchAll', () => {
	it('lists matching series and says whether a title match exists', async () => {
		const r = await searchAll(db, 'space epic');
		expect(r.series.map((s) => s.id)).toEqual(['S1']);
		expect(r.films[0].match).toBe('exact');
		expect((await searchAll(db, 'zzzz qqqq')).films).toEqual([]);
	});
});

describe('filters and sort run before pagination', () => {
	it('decade, genre and sort apply to the whole match set, not to one page', async () => {
		for (let i = 1; i <= 5; i++)
			await addFilm(db, `Z${i}`, {
				titleOriginal: `Zorro Night ${i}`,
				searchText: `zorro night ${i}`,
				year: 2000 + i,
				genres: ['drama film']
			});
		await addFilm(db, 'Z9', {
			titleOriginal: 'Zorro Night Old',
			searchText: 'zorro night old',
			year: 1955,
			genres: ['film noir']
		});
		// Unfiltered, the 1950s film is nowhere near the first page of one...
		const first = await searchAll(db, 'zorro', { limit: 1 });
		expect(first.films.map((f) => f.id)).not.toContain('Z9');
		// ...but the decade filter finds it on page one.
		const old = await searchAll(db, 'zorro', { limit: 1, decade: 1950 });
		expect(old.films.map((f) => f.id)).toEqual(['Z9']);
		const noir = await searchAll(db, 'zorro', { limit: 1, genre: 'film noir' });
		expect(noir.films.map((f) => f.id)).toEqual(['Z9']);
		// Page two of a filtered search is still filtered.
		const p2 = await searchAll(db, 'zorro', { limit: 2, offset: 2, decade: 2000 });
		expect(p2.films.map((f) => f.id)).toEqual(['Z3', 'Z4']);
		// Sort: oldest and newest reorder the matches, with relevance as the tie-break.
		expect((await searchAll(db, 'zorro', { sort: 'oldest' })).films[0].id).toBe('Z9');
		expect((await searchAll(db, 'zorro', { sort: 'newest' })).films[0].id).toBe('Z5');
	});

	it('top rated follows the rating, not the number of votes; unrated films come last', async () => {
		configureProviders({ tmdb: true });
		await db.insert(filmTmdb).values([
			{ filmId: 'Z2', tmdbId: 2, voteAverage: 6.5, voteCount: 20000 },
			{ filmId: 'Z3', tmdbId: 3, voteAverage: 8, voteCount: 1000 }
		]);
		const r = await searchAll(db, 'zorro', { sort: 'rating' });
		expect(r.films.slice(0, 2).map((f) => f.id)).toEqual(['Z3', 'Z2']);
		configureProviders({ tmdb: false });
		await db.delete(filmTmdb);
	});

	it('facet counts cover every match and ignore only their own filter', async () => {
		const f = await searchFacets(db, 'zorro');
		expect(f.decades).toEqual([
			{ value: '2000', count: 5 },
			{ value: '1950', count: 1 }
		]);
		expect(f.genres[0]).toEqual({ value: 'drama film', count: 5 });
		const noir = await searchFacets(db, 'zorro', { genre: 'film noir' });
		expect(noir.decades).toEqual([{ value: '1950', count: 1 }]);
		expect(noir.genres.map((g) => g.value).sort()).toEqual(['drama film', 'film noir']);
	});

	it('ignores a nonsense decade instead of failing', async () => {
		const r = await searchAll(db, 'zorro', { decade: Number.NaN });
		expect(r.films.length).toBe(6);
	});
});

describe('one person', () => {
	const titles = async (q: string, person: string) =>
		(await searchAll(db, q, { person, kind: 'all' })).films.map((f) => f.id).sort();
	const cast = (name: string) => ({ cast: [{ name, character: null, profile: null }] });
	beforeAll(async () => {
		// The same actor under a Wikidata id (films) and a TMDB id (shows), and a namesake.
		await addPerson(db, 'Q9001', 'Dana Reyes');
		await addPerson(db, 'T501', 'Dana Reyes');
		await addPerson(db, 'T502', 'Dana Reyes');
		await db
			.update(people)
			.set({ src: { sameAs: { value: 'Q9001' } } })
			.where(eq(people.id, 'T501'));
		await addPerson(db, 'T503', 'Lone Star');
		for (const id of ['Q901', 'Q902', 'Q903', 'Q904', 'Q905'])
			await addFilm(db, id, { kind: id === 'Q902' ? 'show' : 'film' });
		await addFilm(db, 'Q906', { titleOriginal: 'Dana Reyes', searchText: 'dana reyes' });
		await addCredit(db, 'Q901', 'Q9001', 'director');
		await addCredit(db, 'Q902', 'T501', 'cast');
		await addCredit(db, 'Q903', 'T502', 'cast');
		await addCredit(db, 'Q904', 'T503', 'writer');
		await db.insert(filmTmdb).values([
			{ filmId: 'Q903', tmdbId: 903, extras: cast('Dana Reyes') as never },
			{ filmId: 'Q905', tmdbId: 905, extras: cast('Lone Star') as never }
		]);
		configureProviders({ tmdb: true });
	});
	afterAll(() => configureProviders({ tmdb: false }));

	it('joins the films and shows of one person, and leaves out a namesake and a title of that name', async () => {
		expect(await titles('Dana Reyes', 'Q9001')).toEqual(['Q901', 'Q902']);
		expect(await titles('Dana Reyes', 'T501')).toEqual(['Q901', 'Q902']);
		expect(await titles('Dana Reyes', 'T502')).toEqual(['Q903']);
	});
	it('reads cast lists by name only when one person has the name', async () => {
		expect(await titles('Lone Star', 'T503')).toEqual(['Q904', 'Q905']);
		expect(await titles('Lone Star', 'name')).toEqual(['Q904', 'Q905']);
		expect((await searchAll(db, 'Lone Star', { person: 'name' })).person?.name).toBe('Lone Star');
	});
	it('lists the people when a name alone cannot tell them apart, each once', async () => {
		const r = await searchAll(db, 'Dana Reyes', { person: 'name' });
		expect(r.person).toBeNull();
		expect(r.people.map((p) => [p.id, p.films]).sort()).toEqual([
			['Q9001', 2],
			['T502', 1]
		]);
	});
	it('finds nothing for a full name nobody has', async () => {
		expect(await titles('Nobody Atall', 'name')).toEqual([]);
	});
	it('counts filters over that person only', async () => {
		const f = await searchFacets(db, 'Dana Reyes', { person: 'Q9001', kind: 'all' });
		expect(f.decades).toEqual([{ value: '2000', count: 2 }]);
	});
});
