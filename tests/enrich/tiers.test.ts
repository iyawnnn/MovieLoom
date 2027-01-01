import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import * as s from '../../src/lib/server/db/schema';
import { assignTiers } from '../../src/lib/server/enrich/tiers';
import { testDb } from '../helpers/db';

const { db, close } = await testDb();
afterAll(close);
const now = () => new Date('2026-12-24T00:00:00Z');
const film = (id: string, over: Partial<typeof s.films.$inferInsert> = {}) =>
	db.insert(s.films).values({ id, titleOriginal: id, ...over });
const cert = (value: string) => ({ cert: { source: 'trakt', at: 'x', value } });
const get = async (id: string) => (await db.select().from(s.films).where(eq(s.films.id, id)))[0];

beforeEach(async () => {
	await db.delete(s.canon);
	await db.delete(s.films); // cascades to film_evidence
});

it('puts canon in A with its mature flag, a clean rating in A, no evidence in B', async () => {
	await film('Q1');
	await film('Q2');
	await film('Q3', { src: cert('PG-13') });
	await film('Q4');
	await db.insert(s.canon).values([
		{ filmId: 'Q1', reason: 'r', sourceUrl: 'https://en.wikipedia.org/x', mature: false },
		{ filmId: 'Q2', reason: 'r', sourceUrl: 'https://en.wikipedia.org/y', mature: true }
	]);
	const r = await assignTiers(db, { now });
	expect(r.distribution).toEqual({ A: 3, B: 1, C: 0 });
	expect([
		(await get('Q1')).tier,
		(await get('Q2')).tier,
		(await get('Q3')).tier,
		(await get('Q4')).tier
	]).toEqual(['A', 'A', 'A', 'B']);
	expect((await get('Q2')).mature).toBe(true);
	expect((await get('Q3')).mature).toBe(false);
});

it('sends an adult genre or adult certificate to C even when the film is in canon', async () => {
	await film('Q1', { genres: ['erotic film'] });
	await film('Q2', { src: cert('R-18') });
	await db
		.insert(s.canon)
		.values({ filmId: 'Q1', reason: 'r', sourceUrl: 'https://en.wikipedia.org/x', mature: true });
	const r = await assignTiers(db, { now });
	expect(r.distribution.C).toBe(2);
	expect((await get('Q1')).tier).toBe('C');
});

it('does not promote an unrecognised certificate', async () => {
	await film('Q1', { src: cert('XYZ-99') });
	await assignTiers(db, { now });
	expect((await get('Q1')).tier).toBe('B');
});

it('never overwrites a curated tier', async () => {
	await film('Q1', { tier: 'C', src: { tier: { source: 'curated' } } });
	await film('Q2', { tier: 'A', src: { tier: { source: 'curated' }, ...cert('R-18') } });
	const r = await assignTiers(db, { now });
	expect([(await get('Q1')).tier, (await get('Q2')).tier]).toEqual(['C', 'A']);
	expect(r.skippedCurated).toBe(2);
});

it('reports A to C changes and changes nothing on a second run', async () => {
	await film('Q1', { tier: 'A', src: cert('NC-17') });
	const r1 = await assignTiers(db, { now });
	expect(r1.aToC).toEqual(['Q1']);
	expect(r1.changed).toBe(1);
	const r2 = await assignTiers(db, { now });
	expect(r2).toMatchObject({ changed: 0, aToC: [] });
});

it('holds a canon film when a reviewed adult rating was missing from the providers', async () => {
	await film('Q1', { tier: 'A' });
	await db
		.insert(s.canon)
		.values({ filmId: 'Q1', reason: 'r', sourceUrl: 'https://en.wikipedia.org/x' });
	const r = await assignTiers(db, {
		now,
		reviewedAdultRatings: new Map([['Q1', 'R-18: https://example.com/reviewed-rating']])
	});
	expect(r.aToC).toEqual(['Q1']);
	expect((await get('Q1')).tier).toBe('C');
});

describe('Wikidata evidence (film_evidence)', () => {
	const evidence = (filmId: string, over: Partial<typeof s.filmEvidence.$inferInsert> = {}) =>
		db.insert(s.filmEvidence).values({ filmId, ...over });
	const award = [{ id: 'Q10', label: 'FAMAS Award for Best Picture' }];

	beforeEach(async () => {
		await db.delete(s.filmEvidence);
	});

	it('promotes on a real award, and not on a film nobody looked up', async () => {
		await film('Q1');
		await film('Q2');
		await evidence('Q1', { awards: award });
		const r = await assignTiers(db, { now });
		expect(r.bToA).toEqual(['Q1']);
		expect([(await get('Q1')).tier, (await get('Q2')).tier]).toEqual(['A', 'B']);
	});

	it('an adult signal sends even a canon, awarded film to C and reports A to C', async () => {
		await film('Q1', { tier: 'A' });
		await db
			.insert(s.canon)
			.values({ filmId: 'Q1', reason: 'r', sourceUrl: 'https://en.wikipedia.org/x' });
		await evidence('Q1', {
			awards: award,
			adultClasses: [{ id: 'Q599558', label: 'erotic film' }]
		});
		const r = await assignTiers(db, { now });
		expect((await get('Q1')).tier).toBe('C');
		expect(r.aToC).toEqual(['Q1']);
	});

	it('an adult-industry award or company is a signal, not evidence', async () => {
		await film('Q1');
		await film('Q2');
		await evidence('Q1', { awards: [{ id: 'Q11', label: 'AVN Award for Best Film' }] });
		await evidence('Q2', {
			awards: award,
			producers: [{ id: 'Q12', label: 'Vivamax' }]
		});
		await assignTiers(db, { now });
		expect([(await get('Q1')).tier, (await get('Q2')).tier]).toEqual(['C', 'C']);
	});

	it('an unlabelled award cannot be vetted and promotes nothing', async () => {
		await film('Q1');
		await evidence('Q1', { awards: [{ id: 'Q10', label: '' }] });
		await assignTiers(db, { now });
		expect((await get('Q1')).tier).toBe('B');
	});

	it.each([
		['not an array', { awards: 'oops' }],
		['entries without a label', { awards: [{ id: 'Q10' }] }],
		['a bad id', { nominations: [{ id: 'x', label: 'Oscar' }] }]
	])('garbage evidence (%s) promotes nothing', async (_n, over) => {
		await film('Q1');
		await evidence('Q1', { awards: award, ...over });
		const r = await assignTiers(db, { now });
		expect((await get('Q1')).tier).toBe('B');
		expect(r.bToA).toEqual([]);
	});

	it('an R-rated award winner is A but mature, so default shelves still hide it', async () => {
		await film('Q1', { src: cert('R') });
		await evidence('Q1', { awards: award });
		await assignTiers(db, { now });
		expect(await get('Q1')).toMatchObject({ tier: 'A', mature: true });
	});

	it('a Wikidata rating that conflicts with the Trakt one wins when it is stricter', async () => {
		await film('Q1', { tier: 'A', src: cert('PG') });
		await evidence('Q1', { ratings: [{ id: 'Q20', label: 'NC-17' }] });
		const r = await assignTiers(db, { now });
		expect((await get('Q1')).tier).toBe('C');
		expect(r.aToC).toEqual(['Q1']);
	});

	it('a Wikidata PG rating counts as rating evidence', async () => {
		await film('Q1');
		await evidence('Q1', { ratings: [{ id: 'Q20', label: 'PG' }] });
		await assignTiers(db, { now });
		expect((await get('Q1')).tier).toBe('A');
	});

	it('never promotes on a company unless asked, and then only a derived, clean one', async () => {
		const co = [{ id: 'Q50', label: 'Big Studio' }];
		for (let i = 0; i < 4; i++) {
			await film(`V${i}`);
			await evidence(`V${i}`, { awards: award, distributors: co });
		}
		await film('Q1');
		await evidence('Q1', { distributors: co });
		await assignTiers(db, { now });
		expect((await get('Q1')).tier).toBe('B');
		await assignTiers(db, { now, companies: true });
		expect((await get('Q1')).tier).toBe('A');
		await film('Bad');
		await evidence('Bad', {
			distributors: co,
			adultClasses: [{ id: 'Q599558', label: 'erotic film' }]
		});
		await assignTiers(db, { now, companies: true });
		expect((await get('Q1')).tier).toBe('B'); // one adult film disqualifies the company
	});

	it('dryRun reports the moves and writes nothing', async () => {
		await film('Q1');
		await evidence('Q1', { awards: award });
		const r = await assignTiers(db, { now, dryRun: true });
		expect(r.bToA).toEqual(['Q1']);
		expect((await get('Q1')).tier).toBe('B');
	});

	it('is idempotent with evidence in place', async () => {
		await film('Q1');
		await film('Q2');
		await evidence('Q1', { awards: award });
		await evidence('Q2', { adultClasses: [{ id: 'Q599558', label: 'erotic film' }] });
		await assignTiers(db, { now });
		expect(await assignTiers(db, { now })).toMatchObject({
			changed: 0,
			aToC: [],
			aToB: [],
			bToA: [],
			heldC: []
		});
	});

	it('a film already in C never leaves it automatically, even if its evidence later looks clean', async () => {
		await film('Q1', { tier: 'C' });
		await evidence('Q1', { awards: award }); // the adult facts are gone from a later refresh
		const r = await assignTiers(db, { now });
		expect((await get('Q1')).tier).toBe('C');
		expect(r.heldC).toEqual(['Q1']);
		expect(r.distribution).toMatchObject({ C: 1, A: 0 });
	});

	const erotic = { adultClasses: [{ id: 'Q599558', label: 'erotic film' }] };
	const known = (filmId: string, tmdbId: number, over = {}) =>
		db
			.insert(s.filmTmdb)
			.values({ filmId, tmdbId, voteCount: 30_000, certification: 'R', ...over });

	it('repeated runs never hide a well-known film for a loose label, and still hide an obscure one', async () => {
		await film('Q1', { tier: 'A', mature: true });
		await known('Q1', 1);
		await evidence('Q1', erotic);
		await film('Q2', { tier: 'A', mature: true });
		await known('Q2', 2, { voteCount: 28 });
		await evidence('Q2', erotic);
		for (let run = 0; run < 2; run++) await assignTiers(db, { now, useLead: true });
		expect(await get('Q1')).toMatchObject({ tier: 'A', mature: true });
		expect((await get('Q2')).tier).toBe('C');
	});

	it('an adult-led service gets no benefit from a large audience', async () => {
		await film('Q1');
		await known('Q1', 1, { extras: { companies: ['Vivamax'] } });
		await evidence('Q1', erotic);
		await film('Q2');
		await known('Q2', 2, { certification: 'R-18', extras: { companies: ['Vivamax'] } });
		await film('Q3', { genres: ['erotic drama'] });
		await known('Q3', 3, { extras: { companies: ['Vivamax'] } });
		const r = await assignTiers(db, { now });
		expect(r.distribution).toEqual({ A: 0, B: 0, C: 3 });
	});

	it('ignores a whole rating scale on Wikidata, not one contradicting rating', async () => {
		await film('Q1');
		await known('Q1', 1, { voteCount: 50, certification: 'PG' });
		await evidence('Q1', {
			ratings: ['X', 'M', 'G', 'PG', 'NC-17'].map((label, i) => ({ id: `Q${20 + i}`, label }))
		});
		await film('Q2');
		await evidence('Q2', {
			ratings: ['X', 'PG'].map((label, i) => ({ id: `Q${20 + i}`, label }))
		});
		await assignTiers(db, { now });
		expect(await get('Q1')).toMatchObject({ tier: 'A', mature: false });
		expect((await get('Q2')).tier).toBe('C');
	});

	it('releases only the reviewed films it is given, and only when the rules clear them', async () => {
		for (const [i, id] of ['Q1', 'Q2', 'Q3'].entries()) {
			await film(id, { tier: 'C' });
			await known(id, i + 1, id === 'Q3' ? { adult: true } : {});
			await evidence(id, erotic);
		}
		const r = await assignTiers(db, { now, release: new Set(['Q1', 'Q3']) });
		expect([(await get('Q1')).tier, (await get('Q2')).tier, (await get('Q3')).tier]).toEqual([
			'A',
			'C',
			'C'
		]);
		expect(r.heldC).toEqual(['Q2']);
	});

	it('deleting a film deletes its evidence', async () => {
		await film('Q1');
		await evidence('Q1', { awards: award });
		await db.delete(s.films);
		expect(await db.select().from(s.filmEvidence)).toEqual([]);
	});
});

it('sends a film TMDB flags as adult to C, even in canon with a clean rating, and keeps it there on a rerun', async () => {
	await film('Q1', { src: cert('PG-13') });
	await db.insert(s.canon).values({
		filmId: 'Q1',
		reason: 'r',
		sourceUrl: 'https://en.wikipedia.org/x',
		mature: false
	});
	await db.insert(s.filmTmdb).values({ filmId: 'Q1', tmdbId: 1, adult: true });
	await assignTiers(db, { now });
	expect((await get('Q1')).tier).toBe('C');
	await assignTiers(db, { now });
	expect((await get('Q1')).tier).toBe('C');
});
