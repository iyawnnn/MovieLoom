import { afterAll, beforeEach, expect, it } from 'vitest';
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
	await db.delete(s.films);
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
