import { afterAll, beforeEach, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import * as s from '../../src/lib/server/db/schema';
import { attach, discoverTmdb } from '../../src/lib/server/enrich/tmdb-discover';
import { filmRow, genreLabels } from '../../src/lib/server/enrich/tmdb-row';
import type { TmdbDetails, TmdbListItem } from '../../src/lib/server/enrich/tmdb';
import { testDb } from '../helpers/db';

const { db, close } = await testDb();
afterAll(close);

const det = (id: number, over: Partial<TmdbDetails> = {}): TmdbDetails => ({
	id,
	title: `Film ${id}`,
	original_title: `Film ${id}`,
	release_date: '2026-11-20',
	overview: 'A story.',
	adult: false,
	runtime: 101,
	status: 'Released',
	vote_average: 7.4,
	vote_count: 1500,
	popularity: 80,
	genres: [
		{ id: 35, name: 'Comedy' },
		{ id: 10749, name: 'Romance' }
	],
	production_countries: [{ iso_3166_1: 'US', name: 'United States of America' }],
	spoken_languages: [{ iso_639_1: 'en', english_name: 'English' }],
	poster_path: `/p${id}.jpg`,
	backdrop_path: `/b${id}.jpg`,
	credits: {
		cast: [
			{ id: 1, name: 'Ann Actor' },
			{ id: 2, name: 'Bo Actor' }
		],
		crew: [{ id: 9, name: 'Dee Director', job: 'Director' }]
	},
	keywords: { keywords: [{ id: 1, name: 'friendship' }] },
	release_dates: {
		results: [{ iso_3166_1: 'US', release_dates: [{ certification: 'PG-13', type: 3 }] }]
	},
	external_ids: { imdb_id: `tt90000${id}`, wikidata_id: null },
	...over
});
const item = (id: number, over: Partial<TmdbListItem> = {}): TmdbListItem => ({
	id,
	title: `Film ${id}`,
	release_date: '2026-11-20',
	vote_average: 7.4,
	vote_count: 1500,
	popularity: 80,
	adult: false,
	...over
});
const rig = (lists: Record<string, TmdbListItem[]>, byId: Record<number, TmdbDetails>) => ({
	tmdb: {
		list: (path: string, _p?: Record<string, string | number>, page = 1) =>
			Promise.resolve(
				page === 1
					? { kind: 'found' as const, results: lists[path] ?? [], totalPages: 1 }
					: { kind: 'found' as const, results: [], totalPages: 1 }
			),
		details: (id: number) =>
			Promise.resolve(
				byId[id] ? { kind: 'found' as const, movie: byId[id] } : { kind: 'not_found' as const }
			)
	},
	now: () => new Date('2026-12-26T00:00:00Z')
});

beforeEach(async () => {
	await db.delete(s.discoverList);
	await db.delete(s.films);
});

it('maps TMDB genres to the catalog labels, romantic comedy included', () => {
	expect(genreLabels(['Comedy', 'Romance', 'Weird'])).toEqual([
		'comedy film',
		'romance film',
		'romantic comedy film'
	]);
	expect(filmRow('T5', det(5))).toMatchObject({
		id: 'T5',
		year: 2026,
		countries: ['United States'],
		languages: ['English'],
		runtime: 101,
		imdbId: 'tt900005'
	});
});

it('imports an unknown film with credits, ratings, artwork and a tier, and stores the list order', async () => {
	const r = await discoverTmdb(
		db,
		rig({ 'trending/movie/week': [item(1), item(2, { adult: true })] }, { 1: det(1) }),
		[
			{
				list: 'trending',
				path: 'trending/movie/week',
				pages: 2,
				keep: true,
				min: { votes: 100 }
			}
		]
	);
	expect(r).toMatchObject({ imported: 1, skippedAdult: 1, errors: 0, ranked: { trending: 1 } });
	const [f] = await db.select().from(s.films).where(eq(s.films.tmdbId, 1));
	expect(f).toMatchObject({ id: 'T1', tier: 'A', mature: false, matchStatus: 'verified' });
	const [t] = await db.select().from(s.filmTmdb).where(eq(s.filmTmdb.filmId, 'T1'));
	expect(t).toMatchObject({ voteCount: 1500, certification: 'PG-13', status: 'Released' });
	expect(await db.select().from(s.credits).where(eq(s.credits.filmId, 'T1'))).toHaveLength(3);
	expect(await db.select().from(s.images).where(eq(s.images.filmId, 'T1'))).toHaveLength(2);
	expect(await db.select().from(s.discoverList)).toEqual([
		expect.objectContaining({ list: 'trending', filmId: 'T1', rank: 1 })
	]);
});

it('keeps a Wikidata id when TMDB knows one, and never duplicates a film held under that IMDb id', async () => {
	await db.insert(s.films).values({ id: 'Q77', titleOriginal: 'Held', imdbId: 'tt900003' });
	const r = await discoverTmdb(
		db,
		rig(
			{ 'movie/popular': [item(3), item(4)] },
			{
				3: det(3), // same IMDb id as Q77: attach, no new row
				4: det(4, { external_ids: { imdb_id: 'tt900004', wikidata_id: 'Q4444' } })
			}
		),
		[{ list: 'popular', path: 'movie/popular', pages: 1, min: { votes: 100 } }]
	);
	expect(r).toMatchObject({ imported: 1, attached: 1 });
	const ids = (await db.select({ id: s.films.id }).from(s.films)).map((x) => x.id).sort();
	expect(ids).toEqual(['Q4444', 'Q77']);
	expect((await db.select().from(s.films).where(eq(s.films.id, 'Q77')))[0].tmdbId).toBe(3);
});

it('does not import weak listings, and keeps an upcoming film that is popular but unrated', async () => {
	const r = await discoverTmdb(
		db,
		rig(
			{
				'movie/upcoming': [
					item(5, { vote_count: 0, popularity: 40 }),
					item(6, { vote_count: 0, popularity: 2 })
				]
			},
			{
				5: det(5, { vote_count: 0, status: 'Post Production', release_dates: undefined }),
				6: det(6)
			}
		),
		[{ list: 'upcoming', path: 'movie/upcoming', pages: 1, keep: true, min: { popularity: 15 } }]
	);
	expect(r).toMatchObject({ imported: 1, skippedWeak: 1 });
	expect(r.skipped).toEqual([
		{ list: 'upcoming', tmdbId: 6, title: 'Film 6', reason: 'below the import floor' }
	]);
	const [f] = await db.select().from(s.films).where(eq(s.films.id, 'T5'));
	expect(f.tier).toBe('A'); // popular enough to be recognisable even with no rating yet
});

it('refreshes ratings of held films from the list rows without a details call', async () => {
	await db.insert(s.films).values({ id: 'Q8', titleOriginal: 'Held', tmdbId: 8 });
	await db.insert(s.filmTmdb).values({ filmId: 'Q8', tmdbId: 8, voteCount: 1, voteAverage: 1 });
	await discoverTmdb(
		db,
		rig({ 'movie/popular': [item(8, { vote_count: 4200, vote_average: 8.1 })] }, {}),
		[{ list: 'popular', path: 'movie/popular', pages: 1, keep: true, min: { votes: 100 } }]
	);
	expect((await db.select().from(s.filmTmdb))[0]).toMatchObject({
		voteCount: 4200,
		voteAverage: 8.1
	});
});

it('hides a held film that TMDB lists as adult: flagged, artwork removed, tier C', async () => {
	await db.insert(s.films).values({ id: 'Q9', titleOriginal: 'Held', tmdbId: 9, tier: 'A' });
	await db.insert(s.filmTmdb).values({ filmId: 'Q9', tmdbId: 9 });
	await db.insert(s.images).values({
		filmId: 'Q9',
		kind: 'poster',
		provider: 'tmdb',
		sourceUrl: 'https://image.tmdb.org/t/p/w500/x.jpg'
	});
	await discoverTmdb(db, rig({ 'movie/popular': [item(9, { adult: true })] }, {}), [
		{ list: 'popular', path: 'movie/popular', pages: 1, min: { votes: 100 } }
	]);
	expect((await db.select().from(s.films).where(eq(s.films.id, 'Q9')))[0].tier).toBe('C');
	expect((await db.select().from(s.filmTmdb))[0].adult).toBe(true);
	expect(await db.select().from(s.images)).toHaveLength(0);
});

it('classifies an import from its own evidence: an explicit keyword goes to tier C, a known NC-17 film is mature', async () => {
	const r = await discoverTmdb(
		db,
		rig(
			{ 'movie/popular': [item(10), item(11)] },
			{
				10: det(10, { keywords: { keywords: [{ id: 5, name: 'Softcore' }] } }),
				11: det(11, {
					release_dates: {
						results: [{ iso_3166_1: 'US', release_dates: [{ certification: 'NC-17', type: 3 }] }]
					}
				})
			}
		),
		[{ list: 'popular', path: 'movie/popular', pages: 1, min: { votes: 100 } }]
	);
	expect(r.imported).toBe(2);
	const rows = await db
		.select({ id: s.films.id, tier: s.films.tier, mature: s.films.mature })
		.from(s.films)
		.orderBy(s.films.id);
	expect(rows.map((x) => [x.tier, x.mature])).toEqual([
		['C', false],
		['A', true]
	]);
});

it('attaches to a held Wikidata id instead of creating a T row, and queues a conflicting identity', async () => {
	await db.insert(s.films).values({ id: 'Q500', titleOriginal: 'Held' });
	await db.insert(s.films).values({ id: 'Q600', titleOriginal: 'Other', imdbId: 'tt1111111' });
	await discoverTmdb(
		db,
		rig(
			{ 'movie/popular': [item(12), item(13)] },
			{
				12: det(12, { external_ids: { imdb_id: 'tt900012', wikidata_id: 'Q500' } }),
				13: det(13, { external_ids: { imdb_id: 'tt900013', wikidata_id: 'Q600' } })
			}
		),
		[{ list: 'popular', path: 'movie/popular', pages: 1, min: { votes: 100 } }]
	);
	const ids = (await db.select({ id: s.films.id }).from(s.films)).map((x) => x.id).sort();
	expect(ids).toEqual(['Q500', 'Q600']);
	expect((await db.select().from(s.films).where(eq(s.films.id, 'Q500')))[0].tmdbId).toBe(12);
	expect(await db.select().from(s.matchReview)).toHaveLength(1);
});

it('reclassifies a held film when TMDB evidence says adult, by IMDb id or by Wikidata id', async () => {
	await db.insert(s.films).values([
		{ id: 'Q700', titleOriginal: 'A', imdbId: 'tt900014', tier: 'A' },
		{ id: 'Q701', titleOriginal: 'B', tier: 'A' },
		{ id: 'Q702', titleOriginal: 'C', tier: 'A' }
	]);
	await discoverTmdb(
		db,
		rig(
			{ 'movie/popular': [item(14), item(15), item(16)] },
			{
				// held by IMDb id, explicit keyword
				14: det(14, {
					keywords: { keywords: [{ id: 5, name: 'softcore' }] },
					external_ids: { imdb_id: 'tt900014', wikidata_id: null }
				}),
				// held by Wikidata id, TMDB adult flag
				15: det(15, { adult: true, external_ids: { imdb_id: 'tt900015', wikidata_id: 'Q701' } }),
				// held by Wikidata id, NC-17 but widely known: kept
				16: det(16, {
					external_ids: { imdb_id: 'tt900016', wikidata_id: 'Q702' },
					release_dates: {
						results: [{ iso_3166_1: 'US', release_dates: [{ certification: 'NC-17', type: 3 }] }]
					}
				})
			}
		),
		[{ list: 'popular', path: 'movie/popular', pages: 1, min: { votes: 100 } }]
	);
	const tiers = (await db.select({ id: s.films.id, tier: s.films.tier }).from(s.films)).sort(
		(a, b) => a.id.localeCompare(b.id)
	);
	expect(tiers.map((t) => t.tier)).toEqual(['C', 'C', 'A']);
});

it('keeps a stored list when TMDB fails, on any page, and says so', async () => {
	await db.insert(s.films).values([
		{ id: 'Q1', titleOriginal: 'Held', tmdbId: 1 },
		{ id: 'Q2', titleOriginal: 'Also held', tmdbId: 2 }
	]);
	await db.insert(s.discoverList).values({ list: 'trending', filmId: 'Q1', rank: 1 });
	const base = rig({}, {});
	const failsFrom = (bad: number) => ({
		...base,
		tmdb: {
			...base.tmdb,
			list: (_p: string, _q?: Record<string, string | number>, page = 1) =>
				Promise.resolve(
					page >= bad
						? { kind: 'error' as const, why: 'HTTP 503' }
						: { kind: 'found' as const, results: [item(2)], totalPages: 2 }
				)
		}
	});
	const plan = [{ list: 'trending', path: 'x', pages: 2, keep: true, min: { votes: 1 } }];
	for (const bad of [1, 2]) {
		const st = await discoverTmdb(db, failsFrom(bad), plan);
		expect(st.failedLists).toEqual(['trending']);
		expect(await db.select().from(s.discoverList)).toMatchObject([{ filmId: 'Q1', rank: 1 }]);
	}
	const st = await discoverTmdb(db, failsFrom(3), plan);
	expect(st.failedLists).toEqual([]);
	expect(await db.select().from(s.discoverList)).toMatchObject([{ filmId: 'Q2', rank: 1 }]);
});

it('completes a title that an interrupted import left without a record', async () => {
	await db.insert(s.films).values(filmRow('T7', det(7)));
	await discoverTmdb(db, rig({}, { 7: det(7) }), []);
	expect(await db.select().from(s.filmTmdb)).toMatchObject([{ filmId: 'T7', tmdbId: 7 }]);
	expect(await db.select().from(s.credits).where(eq(s.credits.filmId, 'T7'))).toHaveLength(3);
});

it('judges a re-read title at once, and keeps one its Wikipedia lead let in', async () => {
	const lead =
		'Harbor Run is a 2001 Philippine action film directed by Ana Cruz. The film stars Leo Santos as a dock worker who finds a stolen shipment.';
	for (const id of ['Q1', 'Q2']) {
		await db
			.insert(s.films)
			.values({ id, titleOriginal: 'Harbor Run', tier: 'A', mature: true, tmdbId: Number(id[1]) });
		await db.insert(s.filmText).values({
			filmId: id,
			lead,
			pageTitle: 'Harbor Run',
			pageUrl: 'https://en.wikipedia.org/wiki/X'
		});
	}
	const now = () => new Date('2027-01-10T00:00:00Z');
	const small = { vote_count: 3, popularity: 0.2, release_dates: undefined };
	await attach(db, now, { id: 'Q1', kind: 'film' }, det(1, small));
	await attach(db, now, { id: 'Q2', kind: 'film' }, det(2, { ...small, adult: true }));
	const rows = await db.select().from(s.films).orderBy(s.films.id);
	expect(rows.map((r) => r.tier)).toEqual(['A', 'C']);
});

it('completes a title another source described without adding a second set of credits', async () => {
	await db.insert(s.films).values({ id: 'Q7', titleOriginal: 'Held', tmdbId: 7 });
	await discoverTmdb(db, rig({}, { 7: det(7) }), []);
	expect(await db.select().from(s.filmTmdb)).toMatchObject([{ filmId: 'Q7' }]);
	expect(await db.select().from(s.credits)).toEqual([]);
});
