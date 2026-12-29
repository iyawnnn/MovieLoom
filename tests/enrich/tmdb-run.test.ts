import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import * as s from '../../src/lib/server/db/schema';
import {
	buildTmdbRelated,
	enrichTmdbFilms,
	filmCertification,
	filmsDue,
	toRecord,
	type Deps
} from '../../src/lib/server/enrich/tmdb-run';
import type { TmdbDetails } from '../../src/lib/server/enrich/tmdb';
import { assignTiers } from '../../src/lib/server/enrich/tiers';
import { testDb } from '../helpers/db';

const { db, close } = await testDb();
afterAll(close);

const imdb = (n: number) => `tt000000${n}`;
const details = (n: number, over: Partial<TmdbDetails> = {}): TmdbDetails => ({
	id: 100 + n,
	imdb_id: imdb(n),
	title: `Film ${n}`,
	overview: ' A story. ',
	tagline: '',
	adult: false,
	original_language: 'tl',
	genres: [{ id: 1, name: 'Horror' }],
	poster_path: `/p${n}.jpg`,
	backdrop_path: `/b${n}.jpg`,
	credits: {
		cast: [{ name: 'A' }, { name: 'B' }],
		crew: [
			{ name: 'D', job: 'Director' },
			{ name: 'E', job: 'Editor' }
		]
	},
	keywords: { keywords: [{ id: 1, name: 'ghost' }] },
	recommendations: { results: [{ id: 102 }, { id: 999 }] },
	similar: { results: [{ id: 103 }] },
	...over
});
const rig = (by: Record<string, TmdbDetails | 'miss' | 'limited'>): Deps => ({
	now: () => new Date('2026-12-26T00:00:00Z'),
	tmdb: {
		byImdb: (i) => {
			const v = by[i];
			if (v === 'miss' || !v) return Promise.resolve({ kind: 'not_found' as const });
			if (v === 'limited') return Promise.resolve({ kind: 'rate_limited' as const });
			return Promise.resolve({ kind: 'found' as const, movie: { id: v.id } });
		},
		details: (id) => {
			const v = Object.values(by).find((x) => typeof x === 'object' && x.id === id) as
				TmdbDetails | undefined;
			return Promise.resolve(
				v ? { kind: 'found' as const, movie: v } : { kind: 'not_found' as const }
			);
		}
	}
});
const seed = (n: number) =>
	db
		.insert(s.films)
		.values({ id: `Q${n}`, imdbId: imdb(n), titleOriginal: `Film ${n}`, year: 2000 });
const t = (n: number) => ({ id: `Q${n}`, imdb: imdb(n) });

beforeEach(async () => {
	for (const x of [s.related, s.images, s.filmTmdb, s.matchReview, s.films] as const)
		await db.delete(x);
});

it('maps a details response to the stored fields', () => {
	expect(toRecord(details(1))).toMatchObject({
		tmdbId: 101,
		overview: 'A story.',
		tagline: null,
		genres: ['Horror'],
		keywords: ['ghost'],
		cast: ['A', 'B'],
		directors: ['D'],
		recommendations: [102, 999],
		similar: [103]
	});
});

it('keeps the film page extras, and only well-formed portrait paths', () => {
	const { extras } = toRecord(
		details(1, {
			release_date: '1999-03-31',
			production_companies: [{ name: 'Studio' }],
			credits: {
				cast: [
					{ name: 'A', character: 'Hero', profile_path: '/a.jpg' },
					{ name: 'B', character: '', profile_path: '/../x?y' }
				],
				crew: []
			}
		})
	);
	expect(extras).toEqual({
		releaseDate: '1999-03-31',
		companies: ['Studio'],
		collectionId: null,
		cast: [
			{ name: 'A', character: 'Hero', profile: '/a.jpg' },
			{ name: 'B', character: null, profile: null }
		]
	});
});

it('attaches the record, links the id and stores artwork references on image.tmdb.org', async () => {
	await seed(1);
	const st = await enrichTmdbFilms(db, rig({ [imdb(1)]: details(1) }), [t(1)]);
	expect(st).toMatchObject({ attached: 1, posters: 1, backdrops: 1, review: 0 });
	const [f] = await db.select().from(s.films).where(eq(s.films.id, 'Q1'));
	expect(f.tmdbId).toBe(101);
	expect(f.id).toBe('Q1');
	const imgs = await db.select().from(s.images);
	expect(imgs.map((i) => i.sourceUrl).sort()).toEqual([
		'https://image.tmdb.org/t/p/w1280/b1.jpg',
		'https://image.tmdb.org/t/p/w500/p1.jpg'
	]);
	expect(await db.select().from(s.filmTmdb)).toHaveLength(1);
});

it('stores no TMDB artwork for an adult-flagged film, removes what was stored, sends it to tier C and queues it despite an older unrelated review', async () => {
	await seed(1);
	await db.insert(s.matchReview).values({
		filmId: 'Q1',
		candidate: { provider: 'tmdb' },
		signals: { reason: 'something else' }
	});
	await db.insert(s.images).values({
		filmId: 'Q1',
		kind: 'poster',
		provider: 'tmdb',
		sourceUrl: 'https://image.tmdb.org/t/p/w500/old.jpg'
	});
	const st = await enrichTmdbFilms(db, rig({ [imdb(1)]: details(1, { adult: true }) }), [t(1)]);
	expect(st).toMatchObject({ attached: 1, adult: 1, posters: 0, backdrops: 0 });
	expect(await db.select().from(s.images)).toHaveLength(0);
	expect(await db.select().from(s.matchReview)).toHaveLength(2);
	const [f] = await db.select({ t: s.films.tier }).from(s.films).where(eq(s.films.id, 'Q1'));
	expect(f.t).toBe('C');
});

it('queues review and attaches nothing when TMDB names a different IMDb id', async () => {
	await seed(1);
	const st = await enrichTmdbFilms(db, rig({ [imdb(1)]: details(1, { imdb_id: 'tt9999999' }) }), [
		t(1)
	]);
	expect(st).toMatchObject({ attached: 0, review: 1 });
	expect(await db.select().from(s.filmTmdb)).toHaveLength(0);
	expect(await db.select().from(s.matchReview)).toHaveLength(1);
});

it('queues review when another film already holds that TMDB id', async () => {
	await seed(1);
	await seed(2);
	await db.update(s.films).set({ tmdbId: 101 }).where(eq(s.films.id, 'Q2'));
	const st = await enrichTmdbFilms(db, rig({ [imdb(1)]: details(1) }), [t(1)]);
	expect(st.review).toBe(1);
});

it('remembers a miss, stops on a rate limit and never writes after it', async () => {
	await seed(1);
	await seed(2);
	const st = await enrichTmdbFilms(db, rig({ [imdb(1)]: 'miss', [imdb(2)]: 'limited' }), [
		t(1),
		t(2)
	]);
	expect(st).toMatchObject({ notFound: 1, stoppedBy: 'rate_limited' });
	const [f] = await db.select({ src: s.films.src }).from(s.films).where(eq(s.films.id, 'Q1'));
	expect(f.src).toHaveProperty('tmdbMiss');
});

it('builds related edges between held films only, recommendations above similar, and replaces old ones', async () => {
	for (const n of [1, 2, 3]) await seed(n);
	await enrichTmdbFilms(
		db,
		rig({
			[imdb(1)]: details(1),
			[imdb(2)]: details(2, { recommendations: {}, similar: {} }),
			[imdb(3)]: details(3, { recommendations: {}, similar: {} })
		}),
		[t(1), t(2), t(3)]
	);
	expect(await buildTmdbRelated(db)).toBe(2);
	const rows = await db.select().from(s.related).where(eq(s.related.filmId, 'Q1'));
	const score = (id: string) => rows.find((r) => r.relatedId === id)?.score;
	expect(rows.every((r) => r.source === 'tmdb')).toBe(true);
	expect(score('Q2')!).toBeGreaterThan(score('Q3')!);
	expect(await buildTmdbRelated(db)).toBe(2);
	expect(await db.select().from(s.related)).toHaveLength(2);
});

it('drops an edge that is gone and leaves other sources alone', async () => {
	for (const n of [1, 2, 3]) await seed(n);
	await db.insert(s.related).values([
		{ filmId: 'Q3', relatedId: 'Q1', source: 'tmdb', score: 1 },
		{ filmId: 'Q3', relatedId: 'Q1', source: 'wikidata', score: 1 }
	]);
	await enrichTmdbFilms(db, rig({ [imdb(1)]: details(1), [imdb(2)]: details(2) }), [t(1), t(2)]);
	await buildTmdbRelated(db);
	const rows = await db.select().from(s.related);
	expect(rows.map((r) => `${r.filmId}-${r.relatedId} ${r.source}`).sort()).toEqual([
		'Q1-Q2 tmdb',
		'Q3-Q1 wikidata'
	]);
});

it('a refresh updates the title, date and length of a film TMDB brought in, and of no other', async () => {
	const created = { created: { source: 'tmdb' }, tmdb: { source: 'tmdb' } };
	await seed(1);
	await seed(2);
	await seed(3);
	const set = (id: string, src: object) =>
		db.update(s.films).set({ src }).where(eq(s.films.id, id));
	await set('Q1', created);
	await set('Q3', { ...created, year: { source: 'wikidata' } });
	const now = { title: 'Real Title', release_date: '2027-05-01', runtime: 99 };
	await enrichTmdbFilms(
		db,
		rig(Object.fromEntries([1, 2, 3].map((n) => [imdb(n), details(n, now)]))),
		[t(1), t(2), t(3)]
	);
	const rows = await db.select().from(s.films).orderBy(s.films.id);
	expect(rows[0]).toMatchObject({
		titleEn: 'Real Title',
		searchText: 'real title',
		year: 2027,
		releaseDate: '2027-05-01',
		runtime: 99
	});
	for (const other of rows.slice(1))
		expect(other).toMatchObject({
			titleOriginal: `Film ${other.id[1]}`,
			titleEn: null,
			year: 2000
		});
});

describe('age ratings', () => {
	const rated = (by: Record<string, [string, number?][]>, companies: string[] = []) =>
		filmCertification(
			details(1, {
				production_companies: companies.map((name) => ({ name })),
				release_dates: {
					results: Object.entries(by).map(([iso_3166_1, list]) => ({
						iso_3166_1,
						release_dates: list.map(([certification, type = 3]) => ({ certification, type }))
					}))
				}
			})
		);
	it('takes the US rating, else the Philippine one, else the Korean one', () => {
		expect(rated({ US: [['R']], PH: [['PG']], KR: [['12']] })).toBe('R');
		expect(rated({ PH: [['pg 13']], KR: [['15']] })).toBe('PG-13');
		expect(rated({ KR: [['15']] })).toBe('KR-15');
		expect(rated({ KR: [['청소년 관람불가']] })).toBe('KR-18');
		expect(rated({ US: [['NR']], KR: [['ALL']] })).toBe('KR-ALL');
		expect(rated({ US: [['NR']] })).toBe('NR');
		expect(rated({})).toBeNull();
	});
	it('reads only ratings those boards give', () => {
		expect(rated({ PH: [['fgfg'], ['Released', 1], ['R-13', 4]] })).toBe('R-13');
		expect(rated({ PH: [['AKA']], KR: [['teen']] })).toBeNull();
	});
	it('takes the strictest rating of the two boards, and none for a film an adult service made', () => {
		expect(rated({ PH: [['R-13']], KR: [['15'], ['18', 4]] })).toBe('KR-18');
		expect(rated({ KR: [['15'], ['청소년관람불가', 1]] })).toBe('KR-18');
		const many = ['One', 'Two', 'Three', 'Four', 'Vivamax'];
		expect(rated({ PH: [['R-16']] }, many)).toBeNull();
		expect(rated({ US: [['PG-13']] }, many)).toBeNull();
		expect(rated({ US: [['NC-17']] }, many)).toBe('NC-17');
		expect(rated({ PH: [['R-16']] }, many.slice(0, 4))).toBe('R-16');
	});
	it('an MTRCB R-18 neither vouches for a film nor hides it, whatever else is listed', () => {
		expect(rated({ PH: [['R-18']] })).toBeNull();
		expect(rated({ PH: [['R-18'], ['R-16', 1]], KR: [['15']] })).toBeNull();
		expect(rated({ US: [['PG-13']], PH: [['R-18']] })).toBe('PG-13');
	});
});

it('a weekly refresh reads what is missing or due, then recent and upcoming films, then the oldest', async () => {
	const at = new Date('2027-01-10T00:00:00Z');
	const add = async (n: number, days: number | null, releaseDate = '2001-01-01') => {
		await seed(n);
		await db
			.update(s.films)
			.set({ releaseDate, tmdbId: n })
			.where(eq(s.films.id, `Q${n}`));
		if (days !== null)
			await db.insert(s.filmTmdb).values({
				filmId: `Q${n}`,
				tmdbId: n,
				fetchedAt: new Date(at.getTime() - days * 86_400_000)
			});
	};
	await add(1, 30);
	await add(2, 60);
	await add(3, 7, '2027-03-01'); // upcoming
	await add(4, 3, '2027-03-01'); // read this week already
	await add(5, 130); // due
	await add(6, null); // never read
	await add(7, 90);
	await db.update(s.films).set({ tier: 'C' }).where(eq(s.films.id, 'Q7'));
	const due = (limit: number) => filmsDue(db, { now: at, days: 120, limit });
	expect((await due(9)).map((r) => r.id)).toEqual(['Q5', 'Q6', 'Q3', 'Q2', 'Q1']);
	expect(await due(1)).toEqual([{ id: 'Q5', imdb: imdb(5), tmdbId: 5 }]);
});

it('refreshes a film without an IMDb id, and remembers one TMDB has removed', async () => {
	await seed(1);
	await seed(2);
	const st = await enrichTmdbFilms(db, rig({ [imdb(1)]: details(1) }), [
		{ id: 'Q1', imdb: null, tmdbId: details(1).id },
		{ id: 'Q2', imdb: null, tmdbId: 987_654 }
	]);
	expect(st).toMatchObject({ attached: 1, notFound: 1, errors: 0 });
	const [gone] = await db.select().from(s.films).where(eq(s.films.id, 'Q2'));
	expect(gone.src).toHaveProperty('tmdbMiss');
});

it('no mild rating from any source puts a film an adult service made on the shelves', async () => {
	const companies = ['One', 'Two', 'Three', 'Four', 'Five', 'Vivamax'];
	for (const n of [1, 2]) {
		await seed(n);
		await db
			.update(s.films)
			.set({ src: { cert: { source: 'trakt', value: 'PG-13' } } })
			.where(eq(s.films.id, `Q${n}`));
	}
	const small = { vote_count: 1, popularity: 0.1, release_dates: undefined };
	const by = (n: number, list: string[]) =>
		details(n, { ...small, production_companies: list.map((name) => ({ name })) });
	await enrichTmdbFilms(
		db,
		rig({ [imdb(1)]: by(1, companies), [imdb(2)]: by(2, companies.slice(0, 5)) }),
		[t(1), t(2)]
	);
	await assignTiers(db, { now: () => new Date('2027-01-10T00:00:00Z') });
	const rows = await db.select().from(s.films).orderBy(s.films.id);
	expect(rows.map((r) => r.tier)).toEqual(['B', 'A']);
});
