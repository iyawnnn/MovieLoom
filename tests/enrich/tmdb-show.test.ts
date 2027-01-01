// Television beside films: a show and a film that share a TMDB number stay two titles, a show never turns up where films were
// asked for, and TMDB's TV record is read into the shape the rest of the import stores.
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import * as s from '../../src/lib/server/db/schema';
import { importOne } from '../../src/lib/server/enrich/tmdb-discover';
import { buildTmdbRelated } from '../../src/lib/server/enrich/tmdb-run';
import { createTmdb } from '../../src/lib/server/enrich/tmdb';
import {
	asDetails,
	MAX_EPISODES_KEPT,
	showCertification,
	showGenres,
	showParts,
	showsDue,
	type TmdbShow
} from '../../src/lib/server/enrich/tmdb-show';
import { browseFilms, searchFilms } from '../../src/lib/server/catalog';
import { isBroadcast, usableCert } from '../../src/lib/server/enrich/tiers';
import { classifyFilm } from '../../src/lib/server/policy/tier';
import { testDb } from '../helpers/db';
import { addFilm } from '../catalog/seed';

const { db, close } = await testDb();
afterAll(close);
beforeEach(async () => {
	await db.delete(s.films);
});

const show = (id: number, over: Partial<TmdbShow> = {}): TmdbShow => ({
	id,
	name: `Harbor Lights ${id}`,
	original_name: `Harbor Lights ${id}`,
	first_air_date: '2020-01-05',
	last_air_date: '2021-03-01',
	status: 'Ended',
	type: 'Scripted',
	overview: 'A town keeps a secret.',
	vote_average: 8.1,
	vote_count: 900,
	popularity: 40,
	origin_country: ['US'],
	original_language: 'en',
	genres: [{ id: 10765, name: 'Sci-Fi & Fantasy' }],
	number_of_seasons: 2,
	number_of_episodes: 3,
	networks: [{ id: 1, name: 'Channel One' }],
	created_by: [{ id: 77, name: 'Cora Creator' }],
	poster_path: '/poster.jpg',
	seasons: [
		{ season_number: 0, name: 'Specials', episode_count: 4 },
		{
			season_number: 1,
			name: 'Season 1',
			air_date: '2020-01-05',
			episode_count: 2,
			episodes: [
				{ episode_number: 1, name: 'Pilot', air_date: '2020-01-05', runtime: 50 },
				{ episode_number: 2, name: 'Tide', air_date: '2020-01-12', runtime: 44 }
			]
		},
		{
			season_number: 2,
			episode_count: 1,
			episodes: [{ episode_number: 1, name: 'Back', runtime: 46 }]
		}
	],
	keywords: { results: [{ id: 5, name: 'time travel' }] },
	content_ratings: { results: [{ iso_3166_1: 'US', rating: 'TV-14' }] },
	aggregate_credits: { cast: [{ id: 1, name: 'Ann Actor', roles: [{ character: 'Mara' }] }] },
	external_ids: { imdb_id: `tt7000${id}`, wikidata_id: null },
	videos: {
		results: [
			{ key: 'aaaaaaaaaaa', site: 'YouTube', type: 'Trailer', official: false },
			{ key: 'bbbbbbbbbbb', site: 'YouTube', type: 'Trailer', official: true },
			{ key: 'ccccccccccc', site: 'YouTube', type: 'Clip', official: true }
		]
	},
	...over
});
const net = (d: TmdbShow) => ({
	tmdb: {
		details: () =>
			Promise.resolve({ kind: 'found' as const, movie: asDetails(d), show: showParts(d) })
	},
	now: () => new Date('2026-12-27T00:00:00Z')
});

describe('reading a TMDB show', () => {
	it('splits joined genres by what the keywords support, and reads the genres television lacks', () => {
		expect(showGenres(['Sci-Fi & Fantasy'], ['time travel'])).toEqual(['Science Fiction']);
		expect(showGenres(['Sci-Fi & Fantasy'], ['dragon'])).toEqual(['Fantasy']);
		expect(showGenres(['Sci-Fi & Fantasy'], [])).toEqual(['Science Fiction', 'Fantasy']);
		expect(showGenres(['Drama'], ['romance', 'psychological horror'])).toEqual([
			'Drama',
			'Horror',
			'Romance'
		]);
		expect(showGenres(['War & Politics'], ['election'])).toEqual([]);
	});
	it('keeps seasons without specials, the usual episode length, and official trailers first', () => {
		const p = showParts(show(1));
		expect(p.seasons.map((x) => x.number)).toEqual([1, 2]);
		expect(p.seasons[0].episodes).toHaveLength(2);
		expect(p.videos).toEqual(['bbbbbbbbbbb', 'aaaaaaaaaaa']);
		expect(p.details).toMatchObject({ seasons: 2, ended: true, mini: false });
		expect(asDetails(show(1)).runtime).toBe(46);
	});
	it('counts a very long season but does not store its list', () => {
		const episodes = Array.from({ length: MAX_EPISODES_KEPT + 1 }, (_, i) => ({
			episode_number: i + 1
		}));
		const [x] = showParts(show(1, { seasons: [{ season_number: 1, episodes }] })).seasons;
		expect(x.episodes).toBeNull();
		expect(x.episodeCount).toBe(MAX_EPISODES_KEPT + 1);
	});
	it('asks for later seasons in blocks of twenty', async () => {
		const urls: string[] = [];
		const tmdb = createTmdb({
			token: 't',
			gapMs: 0,
			sleep: () => Promise.resolve(),
			now: () => 0,
			fetch: (u: unknown) => {
				urls.push(decodeURIComponent(String(u)));
				const seasons = Array.from({ length: 35 }, (_, i) => ({ season_number: i + 1 }));
				return Promise.resolve(
					Response.json({ ...show(9), seasons, 'season/33': { episodes: [{ episode_number: 1 }] } })
				);
			}
		});
		const r = await tmdb.show(9);
		expect(urls).toHaveLength(3);
		expect(urls[2]).toContain('season/33');
		expect(
			r.kind === 'found' && r.show.seasons.find((x) => x.number === 33)?.episodes
		).toHaveLength(1);
	});
});

describe('identity', () => {
	it('a film and a show with one TMDB number are two titles', async () => {
		await addFilm(db, 'T500', { tmdbId: 500, titleOriginal: 'Harbor Lights 500' });
		const r = await importOne(db, net(show(500)), 500);
		expect(r).toEqual({ kind: 'ok', filmId: 'TV500', created: true });
		const rows = await db
			.select({ id: s.films.id, kind: s.films.kind, m: s.films.tmdbId, tv: s.films.tmdbTvId })
			.from(s.films)
			.orderBy(s.films.id);
		expect(rows).toEqual([
			{ id: 'T500', kind: 'film', m: 500, tv: null },
			{ id: 'TV500', kind: 'show', m: null, tv: 500 }
		]);
		expect(await importOne(db, net(show(500)), 500)).toMatchObject({ created: false });
	});
	it('never attaches a show to a film that has its IMDb or Wikidata id', async () => {
		await addFilm(db, 'Q9', { imdbId: 'tt7000501' });
		expect(await importOne(db, net(show(501)), 501)).toMatchObject({ kind: 'error' });
		const byQid = show(502, { external_ids: { imdb_id: null, wikidata_id: 'Q9' } });
		expect(await importOne(db, net(byQid), 502)).toMatchObject({ kind: 'error' });
		expect(await db.$count(s.films)).toBe(1);
	});
	it('a held title with no IMDb id is neither new nor a conflict when imported again', async () => {
		const reviews = await db.$count(s.matchReview); // rows outlive the cleared films
		for (const [n, qid] of [
			[503, null],
			[504, 'Q8504']
		] as const) {
			const title = net(show(n, { external_ids: { imdb_id: null, wikidata_id: qid } }));
			const first = await importOne(db, title, n);
			expect(await importOne(db, title, n)).toEqual({ ...first, created: false });
		}
		expect(await db.$count(s.films)).toBe(2);
		expect(await db.$count(s.matchReview)).toBe(reviews);
	});
	it('the database refuses a film number on a show', async () => {
		await expect(addFilm(db, 'TV1', { kind: 'show', tmdbId: 1 })).rejects.toThrow();
	});
	it('reads recommendations within the kind', async () => {
		await addFilm(db, 'T600', { tmdbId: 600 });
		await importOne(db, net(show(600, { external_ids: { imdb_id: null } })), 600);
		await importOne(
			db,
			net(
				show(601, {
					external_ids: { imdb_id: null },
					recommendations: { results: [{ id: 600 }] }
				})
			),
			601
		);
		await buildTmdbRelated(db);
		const edges = await db
			.select({ b: s.related.relatedId })
			.from(s.related)
			.where(eq(s.related.filmId, 'TV601'));
		expect(edges).toEqual([{ b: 'TV600' }]);
	});
});

describe('which shows are read again', () => {
	it('takes running shows after a week and ended ones after 90 days, the oldest records first', async () => {
		const now = new Date('2027-06-01T00:00:00Z');
		const add = async (id: string, ended: boolean, days: number, popularity: number) => {
			const n = Number(id.slice(2));
			await addFilm(db, id, { kind: 'show', tmdbTvId: n });
			await db.insert(s.showDetails).values({ filmId: id, seasons: 1, episodes: 1, ended });
			await db.insert(s.filmTmdb).values({
				filmId: id,
				tmdbId: n,
				popularity,
				fetchedAt: new Date(now.getTime() - days * 86_400_000)
			});
		};
		await add('TV1', false, 8, 90);
		await add('TV2', false, 3, 99);
		await add('TV3', true, 40, 80);
		await add('TV4', true, 95, 1);
		expect((await showsDue(db, now, 9)).map((r) => r.id)).toEqual(['TV4', 'TV1']);
		expect(await showsDue(db, now, 1)).toEqual([{ id: 'TV4', tv: 4 }]);
	});
});

describe('films by default', () => {
	it('lists and search return films unless shows are asked for', async () => {
		await addFilm(db, 'Q1', { titleOriginal: 'Harbor Lights' });
		await importOne(db, net(show(700, { name: 'Harbor Lights' })), 700);
		const ids = (xs: { id: string }[]) => xs.map((x) => x.id).sort();
		expect(ids((await browseFilms(db)).films)).toEqual(['Q1']);
		expect(ids((await browseFilms(db, { kind: 'show' })).films)).toEqual(['TV700']);
		expect(ids((await browseFilms(db, { kind: 'all' })).films)).toEqual(['Q1', 'TV700']);
		expect(ids(await searchFilms(db, 'harbor lights'))).toEqual(['Q1']);
		const [hit] = await searchFilms(db, 'harbor lights', { kind: 'show' });
		expect(hit).toMatchObject({ id: 'TV700', kind: 'show', seasons: 2, mini: false });
	});
	it('stores what a show page reads', async () => {
		await importOne(db, net(show(701)), 701);
		const [d] = await db.select().from(s.showDetails);
		expect(d).toMatchObject({
			filmId: 'TV701',
			creators: ['Cora Creator'],
			networks: ['Channel One']
		});
		const t = await db.select({ v: s.trailers.videoId, o: s.trailers.origin }).from(s.trailers);
		expect(t).toHaveLength(2);
		expect(t.every((x) => x.o === 'tmdb')).toBe(true);
		expect(await db.$count(s.credits, eq(s.credits.role, 'writer'))).toBe(1);
	});
});

describe('tier of a show', () => {
	it('takes the stricter rating, and Philippine networks only for Philippine shows', () => {
		const both = [
			{ iso_3166_1: 'US', rating: 'NR' },
			{ iso_3166_1: 'PH', rating: 'R-18' }
		];
		expect(showCertification(show(1, { content_ratings: { results: both } }))).toBe('R-18');
		expect(isBroadcast(['TV5'], ['France'])).toBe(false);
		expect(isBroadcast(['TV5'], ['Philippines'])).toBe(true);
	});
	it('reads the Korean rating of a show nobody else rated: 15 vouches for it, 19 does not', () => {
		const cert = (...results: [string, string][]) =>
			showCertification(
				show(1, {
					content_ratings: {
						results: results.map(([iso_3166_1, rating]) => ({ iso_3166_1, rating }))
					}
				})
			);
		expect(cert(['KR', '15'])).toBe('KR-15');
		expect(cert(['KR', '15'], ['US', 'TV-MA'])).toBe('TV-MA');
		expect(cert(['KR', '12'], ['US', 'NR'])).toBe('KR-12');
		expect(cert(['KR', '?'])).toBeNull();
		expect(classifyFilm({ ...base, cert: 'KR-15' }, ctx)).toEqual({ tier: 'A', mature: false });
		expect(classifyFilm({ ...base, cert: 'KR-19' }, ctx).tier).toBe('B');
		expect(classifyFilm({ ...base, cert: 'KR-19', tmdb: tmdb(300) }, ctx)).toEqual({
			tier: 'A',
			mature: true
		});
	});
	it('lets no mild rating vouch for an adult service, and keeps every restrictive one', () => {
		expect(usableCert('SPG', ['Vivamax'])).toBeNull();
		expect(usableCert('SPG', ['GMA Network'])).toBe('SPG');
		for (const c of ['R-18', 'NC-17', 'TV-MA', 'ZZ']) expect(usableCert(c, ['Vivamax'])).toBe(c);
		expect(
			classifyFilm({ ...base, cert: usableCert('R-18', ['Vivamax']), tmdb: tmdb(9000) }, ctx).tier
		).toBe('C');
	});
	const ctx = { canon: new Map(), distributors: new Set<string>() };
	const base = { id: 'TV1', genres: [], awards: 0, distributors: [], show: true };
	const tmdb = (votes: number) => ({ votes, popularity: 1, unreleased: false });
	it('reads TV ratings, a smaller audience floor and Philippine broadcast', () => {
		expect(classifyFilm({ ...base, cert: 'TV-14' }, ctx)).toEqual({ tier: 'A', mature: false });
		expect(classifyFilm({ ...base, cert: 'TV-MA' }, ctx).tier).toBe('B');
		expect(classifyFilm({ ...base, cert: 'TV-MA', tmdb: tmdb(300) }, ctx)).toEqual({
			tier: 'A',
			mature: true
		});
		expect(classifyFilm({ ...base, cert: null, tmdb: tmdb(6) }, ctx).tier).toBe('B');
		expect(classifyFilm({ ...base, cert: null, broadcast: true }, ctx)).toEqual({
			tier: 'A',
			mature: false
		});
		expect(classifyFilm({ ...base, cert: 'TV-MA', broadcast: true }, ctx).mature).toBe(true);
		expect(
			classifyFilm({ ...base, cert: null, broadcast: true, genres: ['erotic film'] }, ctx).tier
		).toBe('C');
	});
});
