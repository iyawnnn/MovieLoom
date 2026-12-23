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
});

describe('query builders', () => {
	it('batches ids into VALUES and sets since + limit for incremental', () => {
		expect(qidBatchQuery(['Q1', 'Q2'])).toContain('VALUES ?film { wd:Q1 wd:Q2 }');
		const q = incrementalQuery('2026-01-02T03:04:05Z', 25);
		expect(q).toContain('schema:dateModified');
		expect(q).toContain('"2026-01-02T03:04:05Z"^^xsd:dateTime');
		expect(q).toContain('LIMIT 25');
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
