// "Similar to X": candidates come from X's related edges first, and the wording never claims more than was matched.
import { afterAll, describe, expect, it, vi } from 'vitest';
import { retrieveCandidates } from '../../src/lib/server/ai/retrieve';
import { createDbUsageStore } from '../../src/lib/server/ai/store';
import { DEFAULT_LIMITS } from '../../src/lib/server/ai/budget';
import { handleCompanion, type CompanionEnv } from '../../src/routes/api/companion/handle';
import { testDb } from '../helpers/db';
import { addFilm, addRelated } from '../catalog/seed';

const { db, close } = await testDb();
afterAll(close);

// A is the anchor. R1..R3 are related (R3 tier C, R2 mature, so only R1 and R4 survive). G1..G12 share A's genre only.
await addFilm(db, 'A', {
	titleOriginal: 'Zorbak Tale',
	genres: ['romance film', 'drama film'],
	year: 1942
});
await addFilm(db, 'R1', { titleOriginal: 'Related One', genres: ['war film'], year: 1950 });
await addFilm(db, 'R2', { titleOriginal: 'Related Mature', genres: ['war film'], mature: true });
await addFilm(db, 'R3', { titleOriginal: 'Related Held', genres: ['war film'], tier: 'C' });
await addFilm(db, 'R4', { titleOriginal: 'Related Four', genres: ['war film'], year: 1960 });
await addFilm(db, 'RB', { titleOriginal: 'Related Unrated', genres: ['war film'], tier: 'B' });
for (const [id, score] of [
	['R1', 9],
	['R2', 8],
	['R3', 7],
	['R4', 3],
	['RB', 5]
] as const)
	await addRelated(db, 'A', id, score);
for (let i = 1; i <= 12; i++)
	await addFilm(db, `G${i}`, {
		titleOriginal: `Genre Mate ${i}`,
		genres: ['drama film'],
		year: 1970 + i
	});
await addFilm(db, 'M1', { titleOriginal: 'Genre Mature', genres: ['drama film'], mature: true });
await addFilm(db, 'C1', { titleOriginal: 'Genre Held', genres: ['drama film'], tier: 'C' });

const ids = (r: { candidates: { id: string }[] }) => r.candidates.map((c) => c.id);

describe('retrieveCandidates with a "similar to" anchor', () => {
	it('puts related tier A films first, never the anchor, tier B, C or mature', async () => {
		const r = await retrieveCandidates(db, 'something similar to Zorbak Tale');
		expect(ids(r).slice(0, 2)).toEqual(['R1', 'R4']);
		for (const bad of ['A', 'R2', 'R3', 'RB', 'M1', 'C1']) expect(ids(r)).not.toContain(bad);
		expect(r.match).toEqual({ kind: 'anchor', title: 'Zorbak Tale' });
		expect(r.structured).toBe(true);
	});
	it('tops up with shared-genre tier A films only up to the needed count, and labels each', async () => {
		const r = await retrieveCandidates(db, 'parang Zorbak Tale');
		expect(ids(r)).toHaveLength(10);
		expect(r.reasons.get('R1')).toBe('Related to Zorbak Tale');
		expect(r.reasons.get('G1')).toBe('Shares genres with Zorbak Tale');
		expect(ids(r).filter((i) => r.reasons.get(i)?.startsWith('Related'))).toEqual(['R1', 'R4']);
	});
	it('resolves a quoted title and a title carrying a year', async () => {
		expect(ids(await retrieveCandidates(db, 'movies like "Zorbak Tale"'))[0]).toBe('R1');
		expect(ids(await retrieveCandidates(db, 'similar to Zorbak Tale (1942)'))[0]).toBe('R1');
	});
	it('does not top up when the related list is already long enough', async () => {
		await addFilm(db, 'X0', { titleOriginal: 'Hub Film', genres: ['comedy film'] });
		for (let i = 1; i <= 12; i++) {
			await addFilm(db, `H${i}`, { titleOriginal: `Hub Rel ${i}`, genres: ['comedy film'] });
			await addRelated(db, 'X0', `H${i}`, i);
		}
		const r = await retrieveCandidates(db, 'similar to Hub Film');
		expect(ids(r)).toHaveLength(12);
		expect(ids(r)[0]).toBe('H12');
		expect([...r.reasons.values()].every((v) => v === 'Related to Hub Film')).toBe(true);
	});
	it('says the anchor is missing, instead of guessing, when its title is not in the catalog', async () => {
		const r = await retrieveCandidates(db, 'something similar to Nonexistent Opus');
		expect(r.candidates).toEqual([]);
		expect(r.match).toEqual({ kind: 'missing', title: 'Nonexistent Opus' });
	});
});

describe('the companion turn for a "similar to" request', () => {
	const env = (fetchImpl?: () => Promise<Response>): CompanionEnv => ({
		db,
		store: createDbUsageStore(db),
		limits: { ...DEFAULT_LIMITS, enabled: false },
		ipSecret: 's',
		fetch: vi.fn(fetchImpl ?? (() => Promise.reject(new Error('no AI')))),
		now: () => new Date('2026-12-24T10:00:00Z')
	});
	const ask = (e: CompanionEnv, message: string) =>
		handleCompanion(e, { body: { message }, ip: '203.0.113.9' });

	it('answers "related to", never "exact match", and shows the related reason on each pick', async () => {
		const r = await ask(env(), 'similar to Zorbak Tale');
		expect(r.reply).toMatch(/related to Zorbak Tale/);
		expect(r.reply).not.toMatch(/exact|couldn't find/i);
		expect(r.picks.map((p) => p.film.id)).toEqual(['R1', 'R4', 'G1']);
		expect(r.picks[0].reason).toBe('Related to Zorbak Tale');
	});
	it('answers in Tagalog for a "parang" request', async () => {
		const r = await ask(env(), 'gusto ko ng parang Zorbak Tale');
		expect(r.reply).toMatch(/kaugnay ng Zorbak Tale/);
	});
	it('uses a newly named anchor instead of filters from an earlier topic', async () => {
		const r = await handleCompanion(env(), {
			body: {
				message: 'Any similar movies to Zorbak Tale?',
				history: [{ role: 'user', content: 'Filipino horror from the 1990s' }]
			},
			ip: '203.0.113.9'
		});
		expect(r.picks.map((p) => p.film.id)).toEqual(['R1', 'R4', 'G1']);
		expect(r.picks[0].reason).toBe('Related to Zorbak Tale');
	});
	it('names the missing anchor honestly, with no picks and no AI call', async () => {
		const e = env();
		const r = await ask(e, 'similar to Nonexistent Opus');
		expect(r).toMatchObject({ notFound: true, picks: [], why: 'no_match' });
		expect(r.reply).toBe('I couldn\'t find "Nonexistent Opus" in the MovieLoom catalog.');
		expect(e.fetch).not.toHaveBeenCalled();
	});
});
