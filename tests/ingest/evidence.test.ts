/* eslint-disable @typescript-eslint/require-await -- fake async fetch/sleep */
// No network: SPARQL goes through an injected fake fetch, the database is an in-memory PGlite.
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { testDb } from '../helpers/db';
import * as s from '../../src/lib/server/db/schema';
import {
	adultHints,
	adultSignals,
	awardCount,
	deriveMainstream,
	emptyEvidence,
	evidenceQuery,
	fetchEvidence,
	keepAdult,
	parseEvidence,
	readEvidence,
	type Evidence
} from '../../src/lib/server/ingest/evidence';
import type { Binding } from '../../src/lib/server/ingest/wikidata';

const E = 'http://www.wikidata.org/entity/';
const b = (film: string, kind: string, id: string, label?: string): Binding => ({
	film: { type: 'uri', value: E + film },
	kind: { type: 'literal', value: kind },
	v: { type: 'uri', value: E + id },
	...(label === undefined ? {} : { vLabel: { type: 'literal', value: label } })
});
const ev = (over: Partial<Evidence> = {}): Evidence => ({ ...emptyEvidence(), ...over });

describe('evidenceQuery', () => {
	it('lists the ids and every adult root, and rejects bad input', () => {
		const q = evidenceQuery(['Q1', 'Q2']);
		expect(q).toContain('wd:Q1 wd:Q2');
		expect(q).toContain('wd:Q185529'); // pornographic film
		expect(() => evidenceQuery([])).toThrow();
		expect(() => evidenceQuery(['Q1; DROP'])).toThrow();
		expect(() => evidenceQuery(Array.from({ length: 101 }, (_, i) => `Q${i + 1}`))).toThrow();
	});
});

describe('parseEvidence', () => {
	it('gives every requested film an entry, even with no rows', () => {
		const m = parseEvidence([], ['Q1', 'Q2']);
		expect([...m.keys()]).toEqual(['Q1', 'Q2']);
		expect(m.get('Q1')).toEqual(emptyEvidence());
	});
	it('sorts rows into lists, de-duplicates and strips NUL from labels', () => {
		const m = parseEvidence(
			[
				b('Q1', 'award', 'Q10', 'FAMAS\u0000 Award'),
				b('Q1', 'award', 'Q10', 'FAMAS Award'),
				b('Q1', 'nomination', 'Q11', 'Urian'),
				b('Q1', 'distributor', 'Q12', 'Studio'),
				b('Q1', 'producer', 'Q13', 'Producer'),
				b('Q1', 'rating', 'Q14', 'PG-13'),
				b('Q1', 'adult', 'Q15', 'erotic film'),
				b('Q1', 'award', 'Q16') // no English label
			],
			['Q1']
		).get('Q1')!;
		expect(m.awards).toEqual([
			{ id: 'Q10', label: 'FAMAS Award' },
			{ id: 'Q16', label: '' }
		]);
		expect(m.nominations).toHaveLength(1);
		expect(m.distributors[0]).toEqual({ id: 'Q12', label: 'Studio' });
		expect(m.ratings[0].label).toBe('PG-13');
		expect(m.adultClasses[0].id).toBe('Q15');
	});
	it('drops rows for films we did not ask about, unknown kinds and non-QID values', () => {
		const m = parseEvidence(
			[
				b('Q9', 'award', 'Q10', 'x'),
				b('Q1', 'mystery', 'Q10', 'x'),
				b('Q1', 'award', 'not-a-qid', 'x'),
				{ film: { value: E + 'Q1' } }
			],
			['Q1']
		);
		expect(m.has('Q9')).toBe(false);
		expect(m.get('Q1')).toEqual(emptyEvidence());
	});
	it('caps each list', () => {
		const rows = Array.from({ length: 100 }, (_, i) => b('Q1', 'award', `Q${i + 100}`, 'a'));
		expect(parseEvidence(rows, ['Q1']).get('Q1')!.awards).toHaveLength(40);
	});
});

describe('readEvidence (stored jsonb is untrusted)', () => {
	const row = (over: Record<string, unknown> = {}) => ({ ...emptyEvidence(), ...over });
	it('accepts a well-formed row', () => {
		expect(readEvidence(row({ awards: [{ id: 'Q1', label: 'x' }] }))?.awards).toHaveLength(1);
	});
	it.each([
		['not an array', { awards: 'oops' }],
		['null', { ratings: null }],
		['entry without a label', { awards: [{ id: 'Q1' }] }],
		['entry with a bad id', { distributors: [{ id: 'Studio', label: 'x' }] }],
		['entry that is not an object', { nominations: [7] }]
	])('rejects %s as a whole', (_n, over) => {
		expect(readEvidence(row(over))).toBeNull();
	});
});

describe('adult signals and award counting', () => {
	it('is empty for ordinary evidence', () => {
		expect(
			adultSignals(
				ev({
					awards: [{ id: 'Q1', label: 'Academy Award for Best Picture' }],
					distributors: [{ id: 'Q2', label: 'Star Cinema' }],
					ratings: [{ id: 'Q3', label: 'PG-13' }]
				})
			)
		).toEqual([]);
	});
	it('flags explicit classes, and a class without a label, as signals', () => {
		for (const label of ['pornographic film', 'softcore pornography', 'pink film', ''])
			expect(adultSignals(ev({ adultClasses: [{ id: 'Q5', label }] })), label).toHaveLength(1);
	});
	it('treats loose genre labels and ratings as hints only', () => {
		for (const label of [
			'erotic film',
			'erotic thriller film',
			'sex comedy',
			'sexploitation film'
		]) {
			const e = ev({ adultClasses: [{ id: 'Q5', label }] });
			expect([adultSignals(e), adultHints(e)], label).toEqual([[], [`class:Q5 ${label}`]]);
		}
		// Labels can be edited by anyone: a class known to be explicit stays so, and a stored label is not replaced by a milder one.
		expect(
			adultSignals(ev({ adultClasses: [{ id: 'Q185529', label: 'erotic film' }] }))
		).toHaveLength(1);
		const before = ev({ adultClasses: [{ id: 'Q9', label: 'gay pornographic film' }] });
		const after = ev({ adultClasses: [{ id: 'Q9', label: 'erotic film' }] });
		expect(keepAdult(before, after).adultClasses).toEqual(before.adultClasses);
		const rated = ev({ ratings: [{ id: 'Q5', label: 'NC-17' }] });
		expect([adultSignals(rated).length, adultHints(rated).length]).toEqual([0, 1]);
	});
	it.each([
		['awards', 'AVN Award for Best Film'],
		['awards', 'XRCO Award'],
		['nominations', 'XBIZ Award for Director of the Year'],
		['awards', 'Hot d’Or'],
		['distributors', 'Vivamax'],
		['producers', 'Sexy Dreams Productions'],
		['producers', 'Adult Film Productions']
	] as const)('flags an adult-industry label in %s: %s', (kind, label) => {
		expect(adultSignals(ev({ [kind]: [{ id: 'Q5', label }] })).length).toBe(1);
	});
	it('does not flag a place that merely contains the letters', () => {
		expect(adultSignals(ev({ producers: [{ id: 'Q5', label: 'Essex Pictures' }] }))).toEqual([]);
	});
	it('counts only labelled, non-adult awards and nominations', () => {
		expect(
			awardCount(
				ev({
					awards: [
						{ id: 'Q1', label: 'FAMAS Award' },
						{ id: 'Q2', label: '' },
						{ id: 'Q3', label: 'AVN Award for Best Film' }
					],
					nominations: [{ id: 'Q4', label: 'Gawad Urian' }]
				})
			)
		).toBe(2);
	});
});

describe('deriveMainstream', () => {
	const co = (id: string, label = id) => ({ id, label });
	const film = (vouched: boolean, companies: string[], adult = false) => ({
		vouched,
		adult,
		companies: companies.map((c) => co(c))
	});
	it('needs enough vouched films and a high enough share', () => {
		const films = [
			...Array.from({ length: 4 }, () => film(true, ['A'])),
			...Array.from({ length: 4 }, () => film(true, ['B'])),
			...Array.from({ length: 10 }, () => film(false, ['B'])),
			...Array.from({ length: 3 }, () => film(true, ['C']))
		];
		expect(deriveMainstream(films)).toEqual(new Set(['A'])); // B: share 4/14; C: only 3 vouched
	});
	it('is disqualified by a single adult film', () => {
		const films = [...Array.from({ length: 6 }, () => film(true, ['A'])), film(false, ['A'], true)];
		expect(deriveMainstream(films).size).toBe(0);
	});
	it('ignores companies without a label', () => {
		const films = Array.from({ length: 6 }, () => ({
			vouched: true,
			adult: false,
			companies: [{ id: 'Q9', label: '' }]
		}));
		expect(deriveMainstream(films).size).toBe(0);
	});
});

const { db, close } = await testDb();
afterAll(close);

describe('adult signals survive the size cap and later refreshes', () => {
	it('keeps an adult-labelled award that arrives after 40 ordinary ones', () => {
		const rows = Array.from({ length: 45 }, (_, i) =>
			b('Q1', 'award', `Q${1000 + i}`, `Prize ${i}`)
		);
		rows.push(b('Q1', 'award', 'Q99999', 'AVN Award for Best Film'));
		rows.push(b('Q1', 'adult', 'Q599558', 'erotic film'));
		const e = parseEvidence(rows, ['Q1']).get('Q1')!;
		expect(e.awards).toHaveLength(41);
		expect([adultSignals(e).length, adultHints(e).length]).toEqual([1, 1]);
	});

	it('keepAdult: a refresh can add adult signals but never drop them', () => {
		const prev = ev({
			adultClasses: [{ id: 'Q599558', label: 'erotic film' }],
			awards: [
				{ id: 'Q1', label: 'AVN Award' },
				{ id: 'Q2', label: 'Oscar' }
			]
		});
		const next = ev({ awards: [{ id: 'Q3', label: 'BAFTA' }] }); // an answer that lost the adult facts
		const out = keepAdult(prev, next);
		expect(out.adultClasses).toEqual(prev.adultClasses);
		expect(out.awards.map((r) => r.id)).toEqual(['Q3', 'Q1']); // benign Q2 is not kept, adult-labelled Q1 is
		expect(keepAdult(null, next)).toBe(next);
	});

	it('keepAdult: a relabelled entry with the same id keeps its adult label; adult ratings are recognised', () => {
		const prev = ev({
			awards: [{ id: 'Q1', label: 'AVN Award' }],
			ratings: [{ id: 'Q7', label: 'X' }]
		});
		const next = ev({ awards: [{ id: 'Q1', label: 'Award' }], ratings: [] });
		const out = keepAdult(prev, next);
		expect(out.awards).toEqual([{ id: 'Q1', label: 'AVN Award' }]);
		expect(out.ratings).toEqual([{ id: 'Q7', label: 'X' }]);
		expect(adultHints(ev({ ratings: [{ id: 'Q7', label: 'NC-17' }] })).length).toBe(1);
		expect(adultHints(ev({ ratings: [{ id: 'Q7', label: 'X' }] })).length).toBe(1);
		expect(adultHints(ev({ ratings: [{ id: 'Q8', label: 'PG' }] }))).toEqual([]);
	});

	it('fetchEvidence: an empty re-fetch leaves the stored adult signal in place', async () => {
		await db.delete(s.films);
		await db.insert(s.films).values({ id: 'Q1', titleOriginal: 'Q1' });
		const rows = [b('Q1', 'adult', 'Q599558', 'erotic film')];
		const run = (bindings: Binding[]) =>
			fetchEvidence({
				db,
				fetch: async () => new Response(JSON.stringify({ results: { bindings } }), { status: 200 }),
				sleep: async () => {},
				now: () => Date.parse('2026-12-24T00:00:00Z'),
				userAgent: 'MovieLoomTest/1.0 (https://example.org/contact)',
				batchSize: 10,
				maxQueries: 5,
				staleDays: 0
			});
		await run(rows);
		await run([]);
		const [row] = await db.select().from(s.filmEvidence);
		expect(row.adultClasses).toEqual([{ id: 'Q599558', label: 'erotic film' }]);
	});

	it('fetchEvidence: an answer without results.bindings is an error and writes nothing', async () => {
		await db.delete(s.films);
		await db.insert(s.films).values({ id: 'Q1', titleOriginal: 'Q1' });
		await expect(
			fetchEvidence({
				db,
				fetch: async () => new Response('{}', { status: 200 }),
				sleep: async () => {},
				now: () => Date.parse('2026-12-24T00:00:00Z'),
				userAgent: 'MovieLoomTest/1.0 (https://example.org/contact)',
				batchSize: 10,
				maxQueries: 5
			})
		).rejects.toThrow(/bindings/);
		expect(await db.select().from(s.filmEvidence)).toEqual([]);
	});
});

describe('fetchEvidence', () => {
	const UA = 'MovieLoomTest/1.0 (https://example.org/contact)';
	const sleep = async () => {};
	const now = () => Date.parse('2026-12-24T00:00:00Z');
	const seed = (ids: string[]) =>
		db.insert(s.films).values(ids.map((id) => ({ id, titleOriginal: id })));
	const json = (rows: Binding[] = []) =>
		new Response(JSON.stringify({ results: { bindings: rows } }), { status: 200 });
	beforeEach(async () => {
		await db.delete(s.films); // cascades to film_evidence
	});

	it('looks up only QID films, in batches, and writes one row per film', async () => {
		await seed(['Q1', 'Q2', 'Q3', 'ml:local-film']);
		const queries: string[] = [];
		const fetch = async (_u: unknown, init?: RequestInit) => {
			const q = new URLSearchParams(init?.body as string).get('query')!;
			queries.push(q);
			return json([b('Q1', 'award', 'Q10', 'FAMAS Award')]);
		};
		const r = await fetchEvidence({
			db,
			fetch,
			sleep,
			now,
			userAgent: UA,
			batchSize: 2,
			maxQueries: 10
		});
		expect(r).toMatchObject({ queries: 2, films: 3, remaining: 0 });
		expect(queries.join()).not.toContain('ml:');
		const rows = await db.select().from(s.filmEvidence);
		expect(rows.map((x) => x.filmId).sort()).toEqual(['Q1', 'Q2', 'Q3']);
		expect(rows.find((x) => x.filmId === 'Q1')?.awards).toEqual([
			{ id: 'Q10', label: 'FAMAS Award' }
		]);
		expect(rows.find((x) => x.filmId === 'Q2')?.awards).toEqual([]);
	});

	it('never exceeds the query ceiling and a second run only does the rest (idempotent)', async () => {
		await seed(['Q1', 'Q2', 'Q3', 'Q4', 'Q5']);
		let calls = 0;
		const fetch = async () => (calls++, json());
		const o = { db, fetch, sleep, now, userAgent: UA, batchSize: 2, maxQueries: 2 };
		expect(await fetchEvidence(o)).toMatchObject({ queries: 2, films: 4, remaining: 1 });
		expect(await fetchEvidence(o)).toMatchObject({ queries: 1, films: 1, remaining: 0 });
		expect(await fetchEvidence(o)).toMatchObject({ queries: 0, films: 0, remaining: 0 });
		expect(calls).toBe(3);
	});

	it('refreshes only stale rows when asked', async () => {
		await seed(['Q1', 'Q2']);
		const fetch = async () => json();
		const o = { db, fetch, sleep, now, userAgent: UA, batchSize: 10, maxQueries: 5 };
		await fetchEvidence(o);
		await db
			.update(s.filmEvidence)
			.set({ fetchedAt: new Date('2026-01-01T00:00:00Z') })
			.where(eq(s.filmEvidence.filmId, 'Q2'));
		expect(await fetchEvidence({ ...o, staleDays: 30 })).toMatchObject({ films: 1 });
	});

	it('retries a batch WDQS cannot finish at half size, and counts it against the ceiling', async () => {
		await seed(['Q1', 'Q2', 'Q3', 'Q4']);
		const sizes: number[] = [];
		const fetch = async (_u: unknown, init?: RequestInit) => {
			const q = new URLSearchParams(init?.body as string).get('query')!;
			const n = (q.match(/wd:Q\d+/g) ?? []).length - 11; // minus the adult roots
			sizes.push(n);
			return n > 2 ? new Response('timeout', { status: 500 }) : json();
		};
		const r = await fetchEvidence({
			db,
			fetch,
			sleep,
			now,
			userAgent: UA,
			batchSize: 4,
			maxQueries: 10
		});
		expect(sizes).toEqual([4, 2, 2]);
		expect(r).toMatchObject({ queries: 3, films: 4, remaining: 0 });
	});

	it('stops on an error without writing a partial batch', async () => {
		await seed(['Q1']);
		const fetch = async () => new Response('nope', { status: 403 });
		await expect(
			fetchEvidence({ db, fetch, sleep, now, userAgent: UA, batchSize: 5, maxQueries: 5 })
		).rejects.toThrow(/403/);
		expect(await db.select().from(s.filmEvidence)).toEqual([]);
	});

	it('reports films that have an adult signal', async () => {
		await seed(['Q1']);
		const fetch = async () => json([b('Q1', 'adult', 'Q185529', 'pornographic film')]);
		const r = await fetchEvidence({
			db,
			fetch,
			sleep,
			now,
			userAgent: UA,
			batchSize: 5,
			maxQueries: 5
		});
		expect(r.withAdultSignal).toBe(1);
	});
});
