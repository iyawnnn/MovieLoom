import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { testDb } from '../helpers/db';
import { addFilm } from '../catalog/seed';
import { namesSomething, retrieveCandidates } from '../../src/lib/server/ai/retrieve';
import { semanticSearch } from '../../src/lib/server/catalog/semantic';
import { createQueryEmbedder } from '../../src/lib/server/ai/query-embedder';
import { DEFAULT_LIMITS } from '../../src/lib/server/ai/budget';
import { resetRateLimits } from '../../src/lib/server/ratelimit';

// PGlite has no pgvector, so the vector query is replaced; what is under test is when it is used and what is done with it.
vi.mock('../../src/lib/server/catalog/semantic', async (orig) => ({
	...(await orig<typeof import('../../src/lib/server/catalog/semantic')>()),
	semanticSearch: vi.fn()
}));

const { db, close } = await testDb();
afterAll(close);
await addFilm(db, 'Q1', { titleOriginal: 'Quiet Harbor', genres: ['drama film'], year: 2011 });
await addFilm(db, 'Q2', { titleOriginal: 'Long Fog', genres: ['drama film'], year: 2015 });
const hit = (id: string, title: string, sim: number) => ({
	film: {
		id,
		kind: 'film' as const,
		title,
		titleOriginal: null,
		year: 2000,
		genres: ['drama film'],
		tier: 'A' as const,
		mature: false,
		posterUrl: null,
		backdropUrl: null
	},
	sim,
	notable: 0,
	quality: 0
});
const search = vi.mocked(semanticSearch);
beforeEach(() => search.mockReset());

describe('namesSomething', () => {
	it('sees names, not sentence openers or lowercase descriptions', () => {
		expect(namesSomething('Deadpool movies and where they fit')).toBe(true);
		expect(namesSomething('Guardians of the Galaxy movies in order')).toBe(true);
		expect(namesSomething('Recommend a quiet drama')).toBe(false);
		expect(namesSomething("I'm in the mood for something slow")).toBe(false);
		expect(namesSomething('slow burn atmospheric movies')).toBe(false);
	});
});

describe('semantic retrieval', () => {
	it('answers a description by meaning, inside the catalog, with an honest lead-in', async () => {
		search.mockResolvedValue([hit('Q1', 'Quiet Harbor', 0.62), hit('Q2', 'Long Fog', 0.6)]);
		const r = await retrieveCandidates(db, 'slow burn atmospheric movies', {
			semantic: () => Promise.resolve([0.1])
		});
		expect(r.candidates.map((c) => c.id)).toEqual(['Q1', 'Q2']);
		expect(r.match).toEqual({ kind: 'described' });
		expect(r.reasons.get('Q1')).toContain('Close to what you described');
	});
	it('ignores weak matches (nonsense text) and unavailable embeddings', async () => {
		search.mockResolvedValue([hit('Q1', 'Quiet Harbor', 0.43)]);
		const weak = await retrieveCandidates(db, 'qxz wlk prt', {
			semantic: () => Promise.resolve([0.1])
		});
		expect(weak.match.kind).not.toBe('described');
		const off = await retrieveCandidates(db, 'slow burn atmospheric movies', {
			semantic: () => Promise.resolve(null)
		});
		expect(off.match.kind).not.toBe('described');
		expect(search).toHaveBeenCalledTimes(1);
	});
	it('does not guess when the request names a film or franchise', async () => {
		const semantic = vi.fn(() => Promise.resolve([0.1]));
		await retrieveCandidates(db, 'Deadpool movies and where they fit', { semantic });
		expect(semantic).not.toHaveBeenCalled();
	});
});

describe('createQueryEmbedder', () => {
	const store = () => {
		const m = new Map<string, number>();
		return {
			get: (s: string, k: string) => Promise.resolve(m.get(`${s}|${k}`) ?? 0),
			increment: (s: string, k: string, by: number) => {
				const v = (m.get(`${s}|${k}`) ?? 0) + by;
				m.set(`${s}|${k}`, v);
				return Promise.resolve(v);
			}
		};
	};
	const vec = Array.from({ length: 1024 }, () => 0.01);
	const ok = () =>
		vi.fn(() =>
			Promise.resolve(new Response(JSON.stringify({ result: { data: [vec] } }), { status: 200 }))
		);
	beforeEach(() => resetRateLimits());

	it('caps one visitor per day without touching the chat budget', async () => {
		const s = store();
		const fetch = ok();
		const e = createQueryEmbedder({
			accountId: 'a',
			token: 't',
			fetch,
			store: s,
			limits: DEFAULT_LIMITS,
			whoScope: 'ip:v'
		})!;
		const got: (number[] | null)[] = [];
		for (let i = 0; i < 17; i++) got.push(await e(`distinct request number ${i}`));
		expect(got.filter(Boolean)).toHaveLength(15);
		const day = new Date().toISOString().slice(0, 10);
		expect(await s.get('embed:ip:v', day)).toBe(15);
		expect(await s.get('embed:site', day)).toBe(15);
		expect(await s.get('neurons', day)).toBe(1);
	});
	it('is off without credentials or when AI is disabled', () => {
		const base = { fetch: ok(), store: store(), limits: DEFAULT_LIMITS, whoScope: 'ip:w' };
		expect(createQueryEmbedder({ ...base })).toBeUndefined();
		expect(
			createQueryEmbedder({
				...base,
				accountId: 'a',
				token: 't',
				limits: { ...DEFAULT_LIMITS, enabled: false }
			})
		).toBeUndefined();
	});
	it('charges the shared neuron counter once and serves a repeat from memory', async () => {
		const s = store();
		const fetch = ok();
		const e = createQueryEmbedder({
			accountId: 'a',
			token: 't',
			fetch,
			store: s,
			limits: DEFAULT_LIMITS,
			whoScope: 'ip:w'
		})!;
		expect(await e('Slow  burn movies')).toHaveLength(1024);
		expect(await e('slow burn movies')).toHaveLength(1024);
		expect(fetch).toHaveBeenCalledTimes(1);
		const day = new Date().toISOString().slice(0, 10);
		expect(await s.get('embed:site', day)).toBe(1);
		expect(await s.get('neurons', day)).toBe(0);
	});
	it('declines when the breaker is open or the daily budget is spent, and survives provider errors', async () => {
		const day = new Date().toISOString().slice(0, 10);
		const s = store();
		await s.increment('breaker', day, 1);
		const f1 = ok();
		const blocked = createQueryEmbedder({
			accountId: 'a',
			token: 't',
			fetch: f1,
			store: s,
			limits: DEFAULT_LIMITS,
			whoScope: 'ip:w'
		})!;
		expect(await blocked('quiet harbor drama')).toBeNull();
		expect(f1).not.toHaveBeenCalled();

		const spent = store();
		await spent.increment('embed:site', day, 1000);
		const f2 = ok();
		const e2 = createQueryEmbedder({
			accountId: 'a',
			token: 't',
			fetch: f2,
			store: spent,
			limits: DEFAULT_LIMITS,
			whoScope: 'ip:w'
		})!;
		expect(await e2('another request entirely')).toBeNull();
		expect(await spent.get('embed:site', day)).toBe(1000);

		const bad = createQueryEmbedder({
			accountId: 'a',
			token: 't',
			fetch: vi.fn(() => Promise.resolve(new Response('no', { status: 500 }))),
			store: store(),
			limits: DEFAULT_LIMITS,
			whoScope: 'ip:w'
		})!;
		expect(await bad('a third request')).toBeNull();
	});
});
