/* eslint-disable @typescript-eslint/require-await -- fake async fetch/sleep */
// No network: every SPARQL call goes through an injected fake fetch, and time through a fake clock.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { testDb } from '../helpers/db';
import * as s from '../../src/lib/server/db/schema';
import type { Db } from '../../src/lib/server/db/types';
import {
	incrementalQuery,
	normalizeBindings,
	qidBatchQuery,
	runIngest,
	runSparql,
	upsertFilms,
	type Binding,
	type NormalizedFilm
} from '../../src/lib/server/ingest/wikidata';
import { norm } from '../../src/lib/server/ingest/match';

const UA = 'MovieLoomTest/1.0 (https://example.org/contact)';
const E = 'http://www.wikidata.org/entity/';

const row = (o: Record<string, string>): Binding =>
	Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { type: 'literal', value: v }]));
const resp = (status: number, rows: Binding[] = [], headers: Record<string, string> = {}) =>
	new Response(JSON.stringify({ results: { bindings: rows } }), { status, headers });

function clock() {
	const c = { t: 0, now: () => c.t, sleep: async (ms: number) => void (c.t += ms) };
	return c;
}

describe('runSparql', () => {
	it('sends the contact User-Agent and the query', async () => {
		const c = clock();
		let seen: RequestInit | undefined;
		const fetch = async (_u: string | URL | Request, init?: RequestInit) => {
			seen = init;
			return resp(200, [row({ film: `${E}Q1` })]);
		};
		const rows = await runSparql('SELECT 1', { fetch, userAgent: UA, ...c });
		expect(rows).toHaveLength(1);
		expect((seen?.headers as Record<string, string>)['User-Agent']).toBe(UA);
		expect(seen?.body as string).toContain('query=SELECT');
	});

	it('never exceeds maxPerMinute in any 60 s window', async () => {
		const c = clock();
		const stamps: number[] = [];
		const fetch = async () => (stamps.push(c.t), resp(200));
		const limiter = { next: 0 };
		for (let i = 0; i < 400; i++)
			await runSparql('q', { fetch, userAgent: UA, ...c, maxPerMinute: 150, limiter });
		expect(stamps).toHaveLength(400);
		for (let i = 0; i < stamps.length; i++) {
			const inWindow = stamps.filter((x) => x >= stamps[i] && x < stamps[i] + 60_000).length;
			expect(inWindow).toBeLessThanOrEqual(150);
		}
	});

	it('honours Retry-After on 429, then succeeds', async () => {
		const c = clock();
		const stamps: number[] = [];
		const fetch = async () => (
			stamps.push(c.t),
			stamps.length === 1 ? resp(429, [], { 'Retry-After': '7' }) : resp(200)
		);
		await runSparql('q', { fetch, userAgent: UA, ...c, limiter: { next: 0 } });
		expect(stamps).toHaveLength(2);
		expect(stamps[1] - stamps[0]).toBeGreaterThanOrEqual(7000);
	});

	it.each([502, 504])(
		'retries a transient gateway error (HTTP %i), then succeeds',
		async (status) => {
			const c = clock();
			let calls = 0;
			const fetch = async () => (++calls === 1 ? resp(status) : resp(200));
			await runSparql('q', { fetch, userAgent: UA, ...c, limiter: { next: 0 } });
			expect(calls).toBe(2);
		}
	);

	it('backs off exponentially on 503 without Retry-After and throws after the retries', async () => {
		const c = clock();
		const stamps: number[] = [];
		const fetch = async () => (stamps.push(c.t), resp(503));
		await expect(
			runSparql('q', { fetch, userAgent: UA, ...c, retries: 3, limiter: { next: 0 } })
		).rejects.toThrow(/503.*3 retries/);
		expect(stamps).toHaveLength(4);
		const gaps = stamps.slice(1).map((x, i) => x - stamps[i]);
		expect(gaps[1]).toBeGreaterThan(gaps[0]);
		expect(gaps[2]).toBeGreaterThan(gaps[1]);
	});

	it('fails fast with a clear error on other statuses', async () => {
		const c = clock();
		const fetch = async () => resp(400);
		await expect(runSparql('q', { fetch, userAgent: UA, ...c })).rejects.toThrow(/400/);
	});

	it('puts a short excerpt of the server message in the error', async () => {
		const c = clock();
		const fetch = async () =>
			new Response('java.util.concurrent.TimeoutException\n at x', { status: 500 });
		await expect(runSparql('q', { fetch, userAgent: UA, ...c })).rejects.toThrow(
			/500.*TimeoutException/
		);
	});
});

describe('query builders', () => {
	it('batches ids into VALUES and sets since + limit for incremental', () => {
		expect(qidBatchQuery(['Q1', 'Q2'])).toContain('VALUES ?film { wd:Q1 wd:Q2 }');
		const q = incrementalQuery('2026-01-02T03:04:05Z', 25);
		expect(q).toContain('schema:dateModified');
		expect(q).toContain('"2026-01-02T03:04:05Z"^^xsd:dateTime');
		expect(q).toContain('LIMIT 25');
	});
	it('forces the page sub-select to run before the detail unions (WDQS otherwise times out)', () => {
		const q = incrementalQuery('1970-01-01T00:00:00Z', 50);
		expect(q).toMatch(/\{ SELECT \?film WHERE \{ hint:Query hint:optimizer "None"\./);
	});
	it('can restrict discovery to films with an IMDb id or an English Wikipedia article', () => {
		expect(incrementalQuery('2026-01-02T03:04:05Z', 25)).not.toContain('P345 ?_');
		const q = incrementalQuery('2026-01-02T03:04:05Z', 25, 'Q928', true);
		expect(q).toContain('FILTER(EXISTS { ?film wdt:P345 ?_imdb }');
		expect(q).toContain('https://en.wikipedia.org/');
	});
	it('rejects ids and cursors that are not QIDs or ISO dates (query injection)', () => {
		expect(() => qidBatchQuery(['Q1 } DROP'])).toThrow();
		expect(() => incrementalQuery('x" ) }', 5)).toThrow();
	});
});

const sample = [
	row({
		film: `${E}Q1`,
		imdb: 'tt0000001',
		titleOriginal: 'Ünï Títle',
		labelEn: 'Uni Title',
		labelTl: 'Pamagat',
		alt: 'Alt One',
		date: '2001-05-06T00:00:00Z',
		runtime: '95',
		countryLabel: 'Philippines',
		languageLabel: 'Tagalog',
		genreLabel: 'drama',
		director: `${E}Q10`,
		directorLabel: 'Dir One',
		cast: `${E}Q20`,
		castLabel: 'Actor One',
		series: `${E}Q30`,
		seriesLabel: 'Saga',
		awardLabel: 'Best Pic',
		distributorLabel: 'Dist Co',
		modified: '2026-03-01T00:00:00Z'
	}),
	row({
		film: `${E}Q1`,
		alt: 'Alt Two',
		genreLabel: 'comedy',
		cast: `${E}Q21`,
		castLabel: 'Actor Two',
		director: `${E}Q10`,
		directorLabel: 'Dir One'
	}),
	row({ film: `${E}Q1`, cast: `${E}Q20`, castLabel: 'Actor One' }),
	row({ titleOriginal: 'No id' })
];

describe('normalizeBindings', () => {
	it('merges multi-row films, strips URLs, drops rows without a QID, records provenance', () => {
		const out = normalizeBindings(sample, '2026-04-01');
		expect(out).toHaveLength(1);
		const f = out[0];
		expect(f.id).toBe('Q1');
		expect(f.imdb).toBe('tt0000001');
		expect(f.titles).toEqual({
			original: 'Ünï Títle',
			en: 'Uni Title',
			tl: 'Pamagat',
			alt: ['Alt One', 'Alt Two']
		});
		expect(f.year).toBe(2001);
		expect(f.releaseDate).toBe('2001-05-06');
		expect(f.runtime).toBe(95);
		expect(f.genres).toEqual(['drama', 'comedy']);
		expect(f.directors).toEqual([{ id: 'Q10', name: 'Dir One' }]);
		expect(f.cast).toEqual([
			{ id: 'Q20', name: 'Actor One' },
			{ id: 'Q21', name: 'Actor Two' }
		]);
		expect(f.seriesIds).toEqual(['Q30']);
		expect(f.seriesNames).toEqual({ Q30: 'Saga' });
		expect(f.awards).toEqual(['Best Pic']);
		expect(f.distributors).toEqual(['Dist Co']);
		expect(f.src.runtime).toEqual({ source: 'wikidata', at: '2026-04-01' });
		expect(f.src.synopsis).toBeUndefined();
	});
});

const film = (over: Partial<NormalizedFilm> = {}): NormalizedFilm => ({
	id: 'Q1',
	titles: { original: 'Ünï Títle', en: null, tl: 'Pamagat', alt: ['Alt'] },
	year: 2001,
	releaseDate: '2001-05-06',
	runtime: 95,
	countries: ['Philippines'],
	languages: [],
	genres: ['drama'],
	directors: [{ id: 'Q10', name: 'Dir One' }],
	cast: [
		{ id: 'Q20', name: 'Actor One' },
		{ id: 'Q21', name: 'Actor Two' }
	],
	seriesIds: ['Q30'],
	seriesNames: { Q30: 'Saga' },
	awards: [],
	distributors: [],
	src: { year: { source: 'wikidata', at: '2026-04-01' } },
	...over
});

let closer: (() => Promise<void>) | undefined;
afterEach(async () => {
	await closer?.();
	closer = undefined;
});
async function setup(): Promise<Db> {
	const t = await testDb();
	closer = t.close;
	return t.db;
}
const counts = async (db: Db) => ({
	films: (await db.select().from(s.films)).length,
	people: (await db.select().from(s.people)).length,
	credits: (await db.select().from(s.credits)).length,
	series: (await db.select().from(s.series)).length,
	members: (await db.select().from(s.seriesMembers)).length
});

describe('upsertFilms', () => {
	it('is idempotent and writes every table', async () => {
		const db = await setup();
		await upsertFilms(db, [film(), film({ id: 'Q2', cast: [{ id: 'Q20', name: 'Actor One' }] })]);
		const first = await counts(db);
		await upsertFilms(db, [film(), film({ id: 'Q2', cast: [{ id: 'Q20', name: 'Actor One' }] })]);
		expect(await counts(db)).toEqual(first);
		expect(first).toEqual({ films: 2, people: 3, credits: 5, series: 1, members: 2 });
	});

	it('computes accent-folded search_text with match.ts norm', async () => {
		const db = await setup();
		await upsertFilms(db, [film()]);
		const [r] = await db.select().from(s.films).where(eq(s.films.id, 'Q1'));
		expect(r.searchText).toBe(norm('Ünï Títle Pamagat Alt'));
		expect(r.searchText).toContain('uni title');
		expect(r.matchStatus).toBe('verified');
	});

	it('never overwrites curated tier, mature or match_status', async () => {
		const db = await setup();
		await db.insert(s.films).values({
			id: 'Q1',
			titleOriginal: 'x',
			tier: 'A',
			mature: true,
			matchStatus: 'review'
		});
		await upsertFilms(db, [film()]);
		const [r] = await db.select().from(s.films).where(eq(s.films.id, 'Q1'));
		expect([r.tier, r.mature, r.matchStatus]).toEqual(['A', true, 'review']);
		expect(r.titleOriginal).toBe('Ünï Títle');
	});

	it('keeps existing values when a later row has no data for a field', async () => {
		const db = await setup();
		await upsertFilms(db, [film()]);
		await upsertFilms(db, [
			film({
				runtime: null,
				genres: [],
				titles: { original: 'Ünï Títle', en: null, tl: null, alt: [] }
			})
		]);
		const [r] = await db.select().from(s.films).where(eq(s.films.id, 'Q1'));
		expect(r.runtime).toBe(95);
		expect(r.genres).toEqual(['drama']);
	});
});

// A fake WDQS that answers QID-batch queries from a map of films.
function fakeWdqs(ids: string[], failOnCall = -1) {
	let calls = 0;
	const fetch = async (_u: string | URL | Request, init?: RequestInit) => {
		calls++;
		if (calls === failOnCall) throw new Error('simulated crash');
		const q = new URLSearchParams(init?.body as string).get('query') ?? '';
		const asked = [...q.matchAll(/wd:(Q\d+)/g)].map((m) => m[1]).filter((i) => ids.includes(i));
		return resp(
			200,
			asked.map((id) =>
				row({
					film: `${E}${id}`,
					titleOriginal: `Film ${id}`,
					date: '2000-01-01T00:00:00Z',
					cast: `${E}Q9${id.slice(1)}`,
					castLabel: `Actor ${id}`,
					modified: '2026-01-01T00:00:00Z'
				})
			)
		);
	};
	return { fetch, calls: () => calls };
}

describe('runIngest', () => {
	const ids = ['Q1', 'Q2', 'Q3', 'Q4', 'Q5'];
	const base = (db: Db, fetch: ReturnType<typeof fakeWdqs>['fetch']) => ({
		db,
		fetch,
		userAgent: UA,
		...clock(),
		job: 'wikidata-test',
		batchSize: 2,
		ids
	});

	it('resumes after a crash from the stored cursor without duplicates', async () => {
		const db = await setup();
		const crashing = fakeWdqs(ids, 2);
		await expect(runIngest(base(db, crashing.fetch))).rejects.toThrow(/simulated crash/);
		let [job] = await db.select().from(s.jobRuns);
		expect(job.status).toBe('failed');
		expect(job.cursor).toEqual({ offset: 2 });
		expect((await counts(db)).films).toBe(2);

		const ok = fakeWdqs(ids);
		await runIngest(base(db, ok.fetch));
		expect(ok.calls()).toBe(2); // batches 2 and 3 only
		const jobs = await db.select().from(s.jobRuns);
		expect(jobs).toHaveLength(1);
		[job] = jobs;
		expect(job.status).toBe('succeeded');
		expect(await counts(db)).toMatchObject({ films: 5, people: 5, credits: 5 });
	});

	it('halves an incremental page that WDQS fails on (timeout), then carries on', async () => {
		const db = await setup();
		const limits: number[] = [];
		const fetch = async (_u: string | URL | Request, init?: RequestInit) => {
			const q = new URLSearchParams(init?.body as string).get('query') ?? '';
			const limit = Number(/LIMIT (\d+)/.exec(q)?.[1]);
			limits.push(limit);
			return limit > 2 ? new Response('timeout', { status: 500 }) : resp(200);
		};
		const r = await runIngest({ db, fetch, userAgent: UA, ...clock(), job: 'inc', batchSize: 8 });
		expect(r.done).toBe(true);
		expect(limits).toEqual([8, 4, 2]);
	});

	it('stops after maxBatches leaving the run resumable', async () => {
		const db = await setup();
		const w = fakeWdqs(ids);
		const r = await runIngest({ ...base(db, w.fetch), maxBatches: 1 });
		expect(r.done).toBe(false);
		const [job] = await db.select().from(s.jobRuns);
		expect(job.status).toBe('running');
		expect(job.cursor).toEqual({ offset: 2 });
		expect((await runIngest(base(db, w.fetch))).done).toBe(true);
		expect(await db.select().from(s.jobRuns)).toHaveLength(1);
		expect((await counts(db)).films).toBe(5);
	});

	it('starts a fresh run after a succeeded one', async () => {
		const db = await setup();
		const w = fakeWdqs(ids);
		await runIngest(base(db, w.fetch));
		await runIngest(base(db, w.fetch));
		expect(await db.select().from(s.jobRuns)).toHaveLength(2);
		expect((await counts(db)).films).toBe(5);
	});
});

describe('hostile or malformed upstream values (security review)', () => {
	const norm1 = (o: Record<string, string>) =>
		normalizeBindings([row({ film: `${E}Q1`, titleOriginal: 'T', ...o })], '2026-01-01')[0];

	it('drops a malformed IMDb id, impossible date and out-of-range runtime', () => {
		expect(norm1({ imdb: "tt1'; DROP TABLE films;--" }).imdb).toBeUndefined();
		expect(norm1({ imdb: 'tt0000001' }).imdb).toBe('tt0000001');
		expect(norm1({ date: '2026-02-30T00:00:00Z' }).releaseDate).toBeNull();
		expect(norm1({ date: '1700-01-01T00:00:00Z' }).releaseDate).toBeNull();
		expect(norm1({ date: '2001-02-03T00:00:00Z' }).releaseDate).toBe('2001-02-03');
		for (const runtime of ['0', '-5', '99999', 'abc'])
			expect(norm1({ runtime }).runtime).toBeNull();
		expect(norm1({ runtime: '95.4' }).runtime).toBe(95);
	});

	it('never lets a duplicate or already-owned imdb_id fail the batch', async () => {
		const db = await setup();
		const mk = (id: string, imdb: string) =>
			normalizeBindings([row({ film: `${E}${id}`, titleOriginal: id, imdb })], '2026-01-01')[0];
		await upsertFilms(db, [mk('Q1', 'tt0000001')]);
		// Q2 claims Q1's id; Q3 and Q4 claim one id twice in the same batch.
		await upsertFilms(db, [mk('Q2', 'tt0000001'), mk('Q3', 'tt0000003'), mk('Q4', 'tt0000003')]);
		const rows = await db.select({ id: s.films.id, imdb: s.films.imdbId }).from(s.films);
		const byId = Object.fromEntries(rows.map((r) => [r.id, r.imdb]));
		expect(byId).toEqual({ Q1: 'tt0000001', Q2: null, Q3: null, Q4: null });
		// Both contests are recorded for review with the QIDs involved, and the loser's provenance is dropped.
		const review = await db.select().from(s.matchReview);
		expect(review.map((r) => r.candidate)).toEqual(
			expect.arrayContaining([
				{ imdb: 'tt0000001', ids: ['Q1', 'Q2'] },
				{ imdb: 'tt0000003', ids: ['Q3', 'Q4'] }
			])
		);
		expect(review).toHaveLength(2);
		const [q2] = await db.select().from(s.films).where(eq(s.films.id, 'Q2'));
		expect(JSON.stringify(q2.src)).not.toContain('imdb');
	});

	it('keeps a contested id withheld on later runs until a reviewer decides', async () => {
		const db = await setup();
		const mk = (id: string, imdb: string) =>
			normalizeBindings([row({ film: `${E}${id}`, titleOriginal: id, imdb })], '2026-01-01')[0];
		await upsertFilms(db, [mk('Q3', 'tt0000003'), mk('Q4', 'tt0000003')]); // tie
		await upsertFilms(db, [mk('Q3', 'tt0000003')]); // later: one claimant alone
		await upsertFilms(db, [mk('Q3', 'tt0000003')]); // and again: no duplicate review rows
		const rows = await db.select({ id: s.films.id, imdb: s.films.imdbId }).from(s.films);
		expect(Object.fromEntries(rows.map((r) => [r.id, r.imdb]))).toEqual({ Q3: null, Q4: null });
		expect(await db.select().from(s.matchReview)).toHaveLength(1);
		// Once decided, the next claim is judged on its own again.
		await db.update(s.matchReview).set({ decision: 'accepted' }); // accepted with no film chosen: nobody
		await upsertFilms(db, [mk('Q3', 'tt0000003')]);
		expect((await db.select().from(s.films).where(eq(s.films.id, 'Q3')))[0].imdbId).toBeNull();
		await db.update(s.matchReview).set({ filmId: 'Q3' }); // the reviewer chose Q3
		await upsertFilms(db, [mk('Q3', 'tt0000003')]);
		const [q3] = await db.select().from(s.films).where(eq(s.films.id, 'Q3'));
		expect(q3.imdbId).toBe('tt0000003');
	});

	it('records a late claimant on the open review and honours a rejection', async () => {
		const db = await setup();
		const mk = (id: string, imdb: string) =>
			normalizeBindings([row({ film: `${E}${id}`, titleOriginal: id, imdb })], '2026-01-01')[0];
		await upsertFilms(db, [mk('Q3', 'tt0000003'), mk('Q4', 'tt0000003')]);
		await upsertFilms(db, [mk('Q5', 'tt0000003')]); // a third film claims the same id later
		const [review] = await db.select().from(s.matchReview);
		expect(review.candidate).toEqual({ imdb: 'tt0000003', ids: ['Q3', 'Q4', 'Q5'] });
		await db.update(s.matchReview).set({ decision: 'rejected' });
		await upsertFilms(db, [mk('Q3', 'tt0000003'), mk('Q6', 'tt0000003')]);
		const ids = (await db.select().from(s.films)).map((f) => f.imdbId);
		expect(ids.every((x) => x === null)).toBe(true);
		// Q6 is not named by the rejection, so its clash with Q3 opens a fresh review a human can see.
		const reviews = await db.select().from(s.matchReview);
		expect(reviews).toHaveLength(2);
		expect(reviews[1].candidate).toEqual({ imdb: 'tt0000003', ids: ['Q3', 'Q4', 'Q5', 'Q6'] });
	});

	it('does not move an id away from its owner, and judges unnamed claimants on their own', async () => {
		const db = await setup();
		const mk = (id: string, imdb: string) =>
			normalizeBindings([row({ film: `${E}${id}`, titleOriginal: id, imdb })], '2026-01-01')[0];
		await upsertFilms(db, [mk('Q1', 'tt0000001')]); // Q1 owns it
		await upsertFilms(db, [mk('Q2', 'tt0000001')]); // contest recorded, Q2 withheld
		await db.update(s.matchReview).set({ decision: 'accepted', filmId: 'Q2' });
		await upsertFilms(db, [mk('Q1', 'tt0000001'), mk('Q2', 'tt0000001')]);
		const byId = async () =>
			Object.fromEntries((await db.select().from(s.films)).map((f) => [f.id, f.imdbId]));
		expect(await byId()).toEqual({ Q1: 'tt0000001', Q2: null }); // no unique violation, no silent transfer
		expect(await db.select().from(s.matchReview)).toHaveLength(1);
		// A rejection names only its own claimants; a stranger with a different, free id is unaffected.
		await db.update(s.matchReview).set({ decision: 'rejected' });
		await upsertFilms(db, [mk('Q7', 'tt0000001'), mk('Q8', 'tt0000008')]);
		expect((await byId()).Q8).toBe('tt0000008');
		// An unnamed film claiming a rejected id alone is withheld and queued, not handed the id.
		expect((await byId()).Q7).toBeNull();
		const last = (await db.select().from(s.matchReview)).at(-1)!;
		expect(last.candidate).toMatchObject({ imdb: 'tt0000001' });
		expect((last.candidate as { ids: string[] }).ids).toEqual(
			expect.arrayContaining(['Q1', 'Q2', 'Q7'])
		);
	});

	it('strips NUL characters so one title cannot fail the batch', () => {
		expect(norm1({ titleOriginal: 'bad\u0000title', labelEn: 'a\u0000b' }).titles).toMatchObject({
			original: 'badtitle',
			en: 'ab'
		});
	});

	it('strips NUL from person labels too', () => {
		const f = normalizeBindings(
			[
				row({
					film: `${E}Q1`,
					titleOriginal: 'T',
					director: `${E}Q9`,
					directorLabel: 'Dir\u0000ector',
					cast: `${E}Q8`,
					castLabel: 'Ac\u0000tor'
				})
			],
			'2026-01-01'
		)[0];
		expect(f.directors).toEqual([{ id: 'Q9', name: 'Director' }]);
		expect(f.cast).toEqual([{ id: 'Q8', name: 'Actor' }]);
	});

	it('does not swallow a non-data error: it rethrows and the cursor does not advance', async () => {
		const db = await setup();
		const w = fakeWdqs(['Q1', 'Q2']);
		const down = new Proxy(db, {
			get(target, prop, recv) {
				if (prop !== 'insert') return Reflect.get(target, prop, recv) as unknown;
				return (table: unknown) => {
					if (table === s.films)
						throw Object.assign(new Error('connection lost'), { cause: { code: '08006' } });
					return (target.insert as (t: never) => unknown)(table as never);
				};
			}
		});
		await expect(
			runIngest({
				db: down,
				fetch: w.fetch,
				userAgent: UA,
				...clock(),
				job: 'down',
				batchSize: 2,
				ids: ['Q1', 'Q2']
			})
		).rejects.toThrow(/connection lost/);
		const [job] = await db.select().from(s.jobRuns);
		expect(job.status).toBe('failed');
		expect(job.cursor).toEqual({ offset: 0 });
		expect(await db.select().from(s.matchReview)).toHaveLength(0);
	});

	it('quarantines a record the database rejects and finishes the job', async () => {
		const db = await setup();
		const w = fakeWdqs(['Q1', 'Q2']);
		const flaky = new Proxy(db, {
			get(target, prop, recv) {
				if (prop !== 'insert') return Reflect.get(target, prop, recv) as unknown;
				return (table: unknown) => {
					const q = (target.insert as (t: never) => { values: (v: unknown) => unknown })(
						table as never
					);
					if (table === s.films) {
						const orig = q.values.bind(q);
						q.values = (v: unknown) => {
							if ([v].flat().some((r) => (r as { id: string }).id === 'Q2'))
								throw Object.assign(new Error('boom'), { cause: { code: '22021' } });
							return orig(v);
						};
					}
					return q;
				};
			}
		});
		const r = await runIngest({
			db: flaky,
			fetch: w.fetch,
			userAgent: UA,
			...clock(),
			job: 'poison',
			batchSize: 2,
			ids: ['Q1', 'Q2']
		});
		expect(r.done).toBe(true);
		expect((await db.select().from(s.jobRuns))[0].status).toBe('succeeded');
		expect((await db.select().from(s.films)).map((f) => f.id)).toEqual(['Q1']);
		const review = await db.select().from(s.matchReview);
		expect(review).toHaveLength(1);
		expect(review[0]).toMatchObject({
			candidate: { id: 'Q2' },
			signals: { reason: 'ingest write failed' }
		});
	});
});

// Opt-in: compare ids against the lab's saved results when LAB_DIR is set. No lab data is copied into the repo.
const labFile = process.env.LAB_DIR && join(process.env.LAB_DIR, 'results', 'wikidata-final.json');
describe.skipIf(!labFile || !existsSync(labFile))('lab parity (LAB_DIR)', () => {
	it('lab QIDs survive normalization as bare ids', () => {
		const lab = JSON.parse(readFileSync(labFile as string, 'utf8')) as {
			match?: { qid: string };
		}[];
		const qids = lab.flatMap((r) => (r.match?.qid ? [r.match.qid] : []));
		const out = normalizeBindings(qids.map((q) => row({ film: `${E}${q}`, titleOriginal: 't' })));
		expect(out.map((f) => f.id).sort()).toEqual([...new Set(qids)].sort());
	});
});
