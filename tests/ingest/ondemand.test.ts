import { afterAll, describe, expect, it, vi } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { films } from '../../src/lib/server/db/schema';
import { createDbUsageStore } from '../../src/lib/server/ai/store';
import {
	createResolver,
	findTitles,
	importFilms,
	type Net
} from '../../src/lib/server/ingest/ondemand';
import { assignTiers } from '../../src/lib/server/enrich/tiers';
import { testDb } from '../helpers/db';
import { getFilm } from '../../src/lib/server/catalog/film';

// Wraps the real classifier so one test can make it fail.
vi.mock('../../src/lib/server/enrich/tiers', async (orig) => {
	const m = await orig<typeof import('../../src/lib/server/enrich/tiers')>();
	return { ...m, assignTiers: vi.fn(m.assignTiers) };
});

const { db, close } = await testDb();
afterAll(close);

type Search = Array<{ id: string }>;
const urlOf = (r: RequestInfo | URL) =>
	typeof r === 'string' ? r : r instanceof URL ? r.href : r.url;

/** A stand-in for Wikidata: the API and the query service answer from the tables given. */
function wikidata(o: {
	en?: Search;
	tl?: Search;
	fuzzy?: string[];
	/** What the films-and-shows-only label search finds. */
	label?: string[];
	films?: Record<string, number>;
	/** What each film goes by; a film without names here is called "Some Title". */
	names?: Record<string, string[]>;
	/** Genre label per film, for the adult filter. */
	genres?: Record<string, string>;
	detail?: object[];
}) {
	const calls: string[] = [];
	const answer = (u: string, body: string): Response => {
		const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
		if (u.includes('/w/api.php')) {
			const p = new URL(u).searchParams;
			calls.push(`api:${p.get('action')}:${p.get('language') ?? p.get('srsearch')}`);
			if (p.get('action') === 'wbsearchentities')
				return json({ search: (p.get('language') === 'tl' ? o.tl : o.en) ?? [] });
			const hits = p.get('srsearch')!.includes('inlabel:') ? o.label : o.fuzzy;
			return json({ query: { search: (hits ?? []).map((title) => ({ title })) } });
		}
		const q = new URLSearchParams(body).get('query') ?? '';
		if (q.includes('?kind')) {
			calls.push('sparql:evidence');
			return json({ results: { bindings: [] } });
		}
		if (q.includes('schema:dateModified')) {
			calls.push('sparql:detail');
			return json({ results: { bindings: o.detail ?? [] } });
		}
		calls.push('sparql:filter');
		return json({
			results: {
				bindings: Object.entries(o.films ?? {}).flatMap(([id, links]) =>
					(o.names?.[id] ?? ['Some Title']).map((name) => ({
						film: { type: 'uri', value: `http://www.wikidata.org/entity/${id}` },
						links: { type: 'literal', value: String(links) },
						name: { type: 'literal', value: name },
						about: { type: 'literal', value: `about ${id}` },
						...(o.genres?.[id] ? { genre: { type: 'literal', value: o.genres[id] } } : {})
					}))
				)
			}
		});
	};
	const fetch = vi.fn((url: RequestInfo | URL, init?: RequestInit) =>
		Promise.resolve(answer(urlOf(url), typeof init?.body === 'string' ? init.body : ''))
	);
	return { fetch, calls };
}
const net = (fetch: typeof globalThis.fetch): Net => ({
	fetch,
	userAgent: 'test (https://example.test)',
	sleep: () => Promise.resolve(),
	now: () => Date.now(),
	maxPerMinute: 1_000_000
});
const row = (id: string, extra: Record<string, string> = {}) => ({
	film: { type: 'uri', value: `http://www.wikidata.org/entity/${id}` },
	labelEn: { type: 'literal', value: 'Imported Thriller' },
	genreLabel: { type: 'literal', value: 'psychological thriller film' },
	date: { type: 'literal', value: '2010-02-19T00:00:00Z' },
	sitelinks: { type: 'literal', value: '80' },
	...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, { type: 'literal', value: v }]))
});

describe('findTitles', () => {
	it('offers films only, most documented first, and is sure of none when two share the name', async () => {
		const w = wikidata({
			en: [{ id: 'Q1' }, { id: 'Q2' }, { id: 'Q3' }],
			films: { Q2: 20, Q3: 90 }
		});
		expect(await findTitles('Some Title', net(w.fetch))).toEqual({
			sure: null,
			choices: [
				{ id: 'Q3', title: 'Some Title', about: 'about Q3' },
				{ id: 'Q2', title: 'Some Title', about: 'about Q2' }
			]
		});
		// Tagalog is not asked when English found something.
		expect(w.calls.map((c) => c.split(':')[0] + ':' + c.split(':')[1])).toEqual([
			'api:wbsearchentities',
			'api:query',
			'sparql:filter'
		]);
	});
	it('is sure of the one that goes by the typed name, whatever its case and accents', async () => {
		const w = wikidata({
			en: [{ id: 'Q1' }, { id: 'Q2' }],
			films: { Q1: 90, Q2: 5 },
			names: { Q1: ['Harbor Run Returns'], Q2: ['Hárbor Run!', 'Another Name'] }
		});
		expect((await findTitles('harbor run', net(w.fetch))).sure).toBe('Q2');
	});
	it('looks among films and shows by name too, so a namesake the plain search left out still counts', async () => {
		const w = wikidata({ en: [{ id: 'Q1' }], label: ['Q2'], films: { Q1: 9, Q2: 80 } });
		const r = await findTitles('Some Title', net(w.fetch));
		expect(r.sure).toBeNull();
		expect(r.choices.map((c) => c.id)).toEqual(['Q2', 'Q1']);
	});
	it('tries Tagalog when English finds nothing', async () => {
		const w = wikidata({ tl: [{ id: 'Q9' }], films: { Q9: 5 } });
		await findTitles('Isang Pamagat', net(w.fetch));
		expect(w.calls.slice(0, 2)).toEqual(['api:wbsearchentities:en', 'api:wbsearchentities:tl']);
	});
	it('falls back to a fuzzy film search for a misspelled title, and only ever offers what it finds', async () => {
		const w = wikidata({ fuzzy: ['Q7'], films: { Q7: 50 }, names: { Q7: ['Shutter Island'] } });
		const r = await findTitles('shuter island', net(w.fetch));
		expect(r).toMatchObject({ sure: null, choices: [{ id: 'Q7', title: 'Shutter Island' }] });
		const sent = w.fetch.mock.calls.map((c) => new URL(urlOf(c[0])).searchParams.get('srsearch'));
		expect(sent).toContain(
			'haswbstatement:P31=Q11424|P31=Q5398426|P31=Q1259759|P31=Q63952888 shuter~ island'
		);
	});
	it('never offers an adult-labelled title', async () => {
		const w = wikidata({ en: [{ id: 'Q1' }], films: { Q1: 9 }, genres: { Q1: 'erotic film' } });
		expect(await findTitles('Some Title', net(w.fetch))).toEqual({ sure: null, choices: [] });
	});
	it('returns nothing, without a call, for text too short to be a title', async () => {
		const w = wikidata({});
		expect(await findTitles('a', net(w.fetch))).toEqual({ sure: null, choices: [] });
		expect(w.fetch).not.toHaveBeenCalled();
	});
	it('sends the contact User-Agent on every call', async () => {
		const w = wikidata({ en: [{ id: 'Q1' }], films: { Q1: 1 } });
		await findTitles('Some Title', net(w.fetch));
		for (const [, init] of w.fetch.mock.calls)
			expect((init?.headers as Record<string, string>)['User-Agent'] ?? '').toContain(
				'example.test'
			);
	});
});

describe('createResolver', () => {
	const now = () => new Date('2026-12-24T10:00:00Z');
	const make = (
		w: ReturnType<typeof wikidata>,
		limits?: Parameters<typeof createResolver>[0]['limits']
	) => createResolver({ db, store: createDbUsageStore(db), net: net(w.fetch), now, limits });
	const ip = { ipHash: 'h1' };

	it('imports a film through the normal rules: stored with provenance, tiered, never above what the evidence allows', async () => {
		const w = wikidata({
			en: [{ id: 'Q100' }],
			films: { Q100: 80 },
			names: { Q100: ['Imported Thriller'] },
			detail: [row('Q100')]
		});
		const r = await make(w)('Imported Thriller', ip);
		expect(r).toEqual({ status: 'imported', ids: ['Q100'] });
		const [f] = await db.select().from(films).where(eq(films.id, 'Q100'));
		expect(f).toMatchObject({
			titleEn: 'Imported Thriller',
			year: 2010,
			genres: ['psychological thriller film']
		});
		expect((f.src as Record<string, { value?: number }>).sitelinks.value).toBe(80);
		// Widely documented, no rating: in the catalog and recommendable, but only to viewers who opted into mature films.
		expect(f).toMatchObject({ tier: 'A', mature: true });
		expect(w.calls).toEqual([
			'api:wbsearchentities:en',
			expect.stringContaining('api:query:'),
			'sparql:filter',
			'sparql:detail',
			'sparql:evidence'
		]);
	});
	it('removes a film it added but could not classify, so nothing unclassified stays searchable', async () => {
		vi.mocked(assignTiers).mockRejectedValueOnce(new Error('classifier down'));
		const w = wikidata({
			en: [{ id: 'Q120' }],
			films: { Q120: 80 },
			names: { Q120: ['Imported Thriller'] },
			detail: [row('Q120')]
		});
		expect(await make(w)('Imported Thriller', ip)).toEqual({ status: 'error' });
		expect(await db.select().from(films).where(eq(films.id, 'Q120'))).toEqual([]);
	});
	it('a thinly documented film is stored but stays tier B (search and direct link only)', async () => {
		const w = wikidata({
			en: [{ id: 'Q101' }],
			films: { Q101: 4 },
			names: { Q101: ['Imported Thriller Two'] },
			detail: [row('Q101', { sitelinks: '4' })]
		});
		await make(w)('Imported Thriller Two', { ipHash: 'h2' });
		const [f] = await db.select().from(films).where(eq(films.id, 'Q101'));
		expect(f).toMatchObject({ tier: 'B', mature: false });
	});
	it('stores nothing for an adult-labelled film, and nothing when the time box runs out before its evidence', async () => {
		const adult = wikidata({
			en: [{ id: 'Q300' }],
			films: { Q300: 90 },
			names: { Q300: ['Adult Title'] },
			detail: [row('Q300', { genreLabel: 'pornographic film', labelEn: 'Adult Title' })]
		});
		expect(await make(adult)('Adult Title', { ipHash: 'a1' })).toEqual({ status: 'miss' });
		const late = wikidata({
			en: [{ id: 'Q301' }],
			films: { Q301: 90 },
			names: { Q301: ['Late Title'] },
			detail: [row('Q301')]
		});
		const slow = createResolver({
			db,
			store: createDbUsageStore(db),
			net: net(late.fetch),
			now,
			budgetMs: 0
		});
		expect(await slow('Late Title', { ipHash: 'a2' })).toEqual({ status: 'miss' });
		const stored = await db
			.select({ id: films.id })
			.from(films)
			.where(inArray(films.id, ['Q300', 'Q301']));
		expect(stored).toEqual([]);
	});
	it('imports nothing on an ambiguous title until one of the offered ones is picked', async () => {
		const w = wikidata({
			en: [{ id: 'Q130' }, { id: 'Q131' }],
			films: { Q130: 80, Q131: 40 },
			names: { Q130: ['Twin Title'], Q131: ['Twin Title'] },
			detail: [row('Q131', { labelEn: 'Twin Title' })]
		});
		const lookup = make(w);
		const who = { ipHash: 'twin' };
		expect(await lookup('Twin Title', who)).toMatchObject({
			status: 'choose',
			choices: [{ id: 'Q130' }, { id: 'Q131' }]
		});
		expect(w.calls).not.toContain('sparql:detail');
		// An id the search did not offer is refused, and the refusal is not remembered as a miss.
		expect(await lookup('Twin Title', who, 'Q999')).toEqual({ status: 'miss' });
		expect(w.calls).not.toContain('sparql:detail');
		expect(await lookup('Twin Title', who, 'Q131')).toEqual({ status: 'imported', ids: ['Q131'] });
		const stored = await db
			.select({ id: films.id })
			.from(films)
			.where(inArray(films.id, ['Q130', 'Q131']));
		expect(stored).toEqual([{ id: 'Q131' }]);
	});
	it('remembers a miss for the day and makes no call the second time', async () => {
		const w = wikidata({});
		const lookup = make(w);
		expect(await lookup('Nothing Like This', { ipHash: 'h3' })).toEqual({ status: 'miss' });
		const calls = w.fetch.mock.calls.length;
		expect(await lookup('nothing like this', { ipHash: 'h3' })).toEqual({
			status: 'denied',
			reason: 'recent_miss'
		});
		expect(w.fetch.mock.calls.length).toBe(calls);
	});
	it('caps lookups per visitor, per signed-in user and for the whole site', async () => {
		const w = wikidata({});
		// Its own day, so the counters of the tests above do not count.
		const lookup = createResolver({
			db,
			store: createDbUsageStore(db),
			net: net(w.fetch),
			now: () => new Date('2027-03-01T10:00:00Z'),
			limits: { siteLookupsPerDay: 4, userLookupsPerDay: 2, ipLookupsPerDay: 1 }
		});
		expect((await lookup('Cap Test One', { ipHash: 'cap-ip' })).status).toBe('miss');
		expect(await lookup('Cap Test Two', { ipHash: 'cap-ip' })).toEqual({
			status: 'denied',
			reason: 'ip_limit'
		});
		expect((await lookup('Cap Test Three', { userId: 'u-cap', ipHash: 'x' })).status).toBe('miss');
		expect((await lookup('Cap Test Four', { userId: 'u-cap', ipHash: 'x' })).status).toBe('miss');
		expect(await lookup('Cap Test Five', { userId: 'u-cap', ipHash: 'x' })).toEqual({
			status: 'denied',
			reason: 'user_limit'
		});
		// Three lookups have counted so far (the refused ones do not reach the site counter); the fourth reaches the cap and the fifth is refused.
		expect((await lookup('Cap Test Six', { userId: 'u-other', ipHash: 'y' })).status).toBe('miss');
		expect(await lookup('Cap Test Seven', { userId: 'u-third', ipHash: 'z' })).toEqual({
			status: 'denied',
			reason: 'site_limit'
		});
	});
	it('does nothing when switched off, and survives an upstream failure', async () => {
		const w = wikidata({});
		const off = createResolver({
			db,
			store: createDbUsageStore(db),
			net: net(w.fetch),
			now,
			enabled: false
		});
		expect(await off('Whatever Title', ip)).toEqual({ status: 'denied', reason: 'disabled' });
		expect(w.fetch).not.toHaveBeenCalled();
		const down = createResolver({
			db,
			store: createDbUsageStore(db),
			net: net(() => Promise.resolve(new Response('x', { status: 500 }))),
			now
		});
		expect(await down('Upstream Down', { ipHash: 'down' })).toEqual({ status: 'error' });
	});
});

describe('a title the plain search misses', () => {
	it('searches names among films and shows only, with quotes taken out', async () => {
		const w = wikidata({ label: ['Q600'], films: { Q600: 3 }, names: { Q600: ['Harbor Run'] } });
		expect((await findTitles('Harbor "Run"', net(w.fetch))).sure).toBe('Q600');
		const asked = w.calls.find((c) => c.includes('inlabel:'))!;
		expect(asked).toContain('haswbstatement:P31=Q11424|P31=Q5398426');
		expect(asked).toContain('inlabel:"Harbor Run"');
	});

	it('imports a show with its TMDB id and first air date, so the weekly job can complete it', async () => {
		const w = wikidata({
			en: [{ id: 'Q700' }],
			films: { Q700: 9 },
			detail: [
				row('Q700', { labelEn: 'Harbor Lights', tv: '4321', started: '2019-05-01T00:00:00Z' }),
				row('Q700', { started: '2019-05-01T00:00:00Z' })
			]
		});
		expect(await importFilms(db, ['Q700'], net(w.fetch))).toEqual(['Q700']);
		const [show] = await db.select().from(films).where(eq(films.id, 'Q700'));
		expect(show).toMatchObject({
			kind: 'show',
			tmdbTvId: 4321,
			releaseDate: '2019-05-01',
			year: 2019
		});
		// No record says whether it ended, so the page must not claim it is still running.
		expect((await getFilm(db, 'Q700'))?.show?.ended).toBeNull();
	});

	it('does not add a second copy of a show held under another id', async () => {
		await db
			.insert(films)
			.values({ id: 'TV99', titleOriginal: 'Held', kind: 'show', tmdbTvId: 99 });
		const w = wikidata({ detail: [row('Q800', { tv: '99' })] });
		expect(await importFilms(db, ['Q800'], net(w.fetch))).toEqual(['TV99']);
		expect(await db.select().from(films).where(eq(films.id, 'Q800'))).toEqual([]);
	});
});
