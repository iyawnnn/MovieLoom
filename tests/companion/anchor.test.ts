// "Similar to X": candidates come from X's related edges first, and the wording never claims more than was matched.
import { afterAll, describe, expect, it, vi } from 'vitest';
import { resetSeriesCache, retrieveCandidates } from '../../src/lib/server/ai/retrieve';
import type { LookupResult } from '../../src/lib/server/ingest/ondemand';
import { createDbUsageStore } from '../../src/lib/server/ai/store';
import { DEFAULT_LIMITS } from '../../src/lib/server/ai/budget';
import { handleCompanion, type CompanionEnv } from '../../src/routes/api/companion/handle';
import { testDb } from '../helpers/db';
import { addFilm, addRelated, addSeries } from '../catalog/seed';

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
await addFilm(db, 'M1', {
	titleOriginal: 'Genre Mature',
	genres: ['drama film'],
	mature: true,
	year: 1945
});
await addFilm(db, 'C1', { titleOriginal: 'Genre Held', genres: ['drama film'], tier: 'C' });

const ids = (r: { candidates: { id: string }[] }) => r.candidates.map((c) => c.id);

describe('retrieveCandidates with a "similar to" anchor', () => {
	it('ranks tier A films that share verified traits, never the anchor, tier B, C or mature', async () => {
		const r = await retrieveCandidates(db, 'something similar to Zorbak Tale');
		expect(ids(r)).toHaveLength(12);
		expect(ids(r).every((i) => i.startsWith('G'))).toBe(true);
		for (const bad of ['A', 'R1', 'R2', 'R3', 'RB', 'M1', 'C1']) expect(ids(r)).not.toContain(bad);
		expect(r.match).toEqual({ kind: 'anchor', title: 'Zorbak Tale' });
		expect(r.structured).toBe(true);
	});
	it('says why each film is close, from labels both films carry, and counts the mature one it held back', async () => {
		const r = await retrieveCandidates(db, 'parang Zorbak Tale');
		expect(r.reasons.get('G1')).toBe('Like Zorbak Tale: drama');
		expect(r.notes).toContainEqual({ kind: 'hidden_mature', count: 1 });
		const open = await retrieveCandidates(db, 'parang Zorbak Tale', { includeMature: true });
		expect(ids(open)).toContain('M1');
		expect(open.notes.some((n) => n.kind === 'hidden_mature')).toBe(false);
	});
	it('prefers the film closer in year when everything else is equal', async () => {
		expect(ids(await retrieveCandidates(db, 'similar to Zorbak Tale'))[0]).toBe('G1');
	});
	it('resolves a quoted title, a title carrying a year and a title followed by chatter', async () => {
		for (const q of [
			'movies like "Zorbak Tale"',
			'similar to Zorbak Tale (1942)',
			'I want movies like Zorbak Tale, what do you recommend?',
			'gusto ko ng parang Zorbak Tale po'
		])
			expect((await retrieveCandidates(db, q)).match).toEqual({
				kind: 'anchor',
				title: 'Zorbak Tale'
			});
	});
	it('forgives a misspelled title, and says which film it took', async () => {
		const r = await retrieveCandidates(db, 'movies like Zorbk Tael');
		expect(r.match).toEqual({ kind: 'anchor', title: 'Zorbak Tale' });
		expect(r.notes).toContainEqual({ kind: 'corrected', from: 'Zorbk Tael', to: 'Zorbak Tale' });
	});
	it('lets a Trakt "related" edge lift a film that is otherwise far away', async () => {
		await addFilm(db, 'T1', { titleOriginal: 'Far Away', genres: ['drama film'], year: 2024 });
		await addRelated(db, 'A', 'T1', 1, 'trakt');
		expect(ids(await retrieveCandidates(db, 'similar to Zorbak Tale'))[0]).toBe('T1');
	});
	it('says the anchor is missing, instead of guessing, when its title is not in the catalog', async () => {
		const r = await retrieveCandidates(db, 'something similar to Nonexistent Opus');
		expect(r.candidates).toEqual([]);
		expect(r.match).toEqual({ kind: 'missing', title: 'Nonexistent Opus' });
	});
	it('imports a missing anchor on demand, then answers from it', async () => {
		const lookup = vi.fn(async (title: string): Promise<LookupResult> => {
			expect(title).toBe('Fresh Import Opus');
			await addFilm(db, 'Z1', {
				titleOriginal: 'Fresh Import Opus',
				genres: ['drama film'],
				year: 1990
			});
			return { status: 'imported', ids: ['Z1'] };
		});
		const r = await retrieveCandidates(db, 'something similar to Fresh Import Opus', { lookup });
		expect(lookup).toHaveBeenCalledWith('Fresh Import Opus');
		expect(r.match).toEqual({ kind: 'anchor', title: 'Fresh Import Opus' });
		expect(r.notes).toContainEqual({ kind: 'imported', title: 'Fresh Import Opus' });
		expect(ids(r).length).toBeGreaterThan(0);
	});
	it('reports a lookup that was refused by the daily limit, and still says the film is missing', async () => {
		const lookup = vi.fn((): Promise<LookupResult> =>
			Promise.resolve({ status: 'denied', reason: 'site_limit' })
		);
		const r = await retrieveCandidates(db, 'similar to Another Missing Film', { lookup });
		expect(r.notes).toContainEqual({ kind: 'lookup_limited' });
		expect(r.match.kind).toBe('missing');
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
		expect(r.picks.map((p) => p.film.id)).toEqual(['T1', 'G1', 'G2', 'G3', 'G4', 'G5']);
		expect(r.picks[1].reason).toBe('Like Zorbak Tale: drama');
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
		expect(r.picks.map((p) => p.film.id)).toEqual(['T1', 'G1', 'G2', 'G3', 'G4', 'G5']);
		expect(r.picks[1].reason).toBe('Like Zorbak Tale: drama');
	});
	it('names the missing anchor honestly, with no picks and no AI call', async () => {
		const e = env();
		const r = await ask(e, 'similar to Nonexistent Opus');
		expect(r).toMatchObject({ notFound: true, picks: [], why: 'no_match' });
		expect(r.reply).toBe('I couldn\'t find "Nonexistent Opus" in the MovieLoom catalog.');
		expect(e.fetch).not.toHaveBeenCalled();
	});
});

describe('franchise requests', () => {
	it('answers a series by its name, its acronym or its first word alone, in release order, and not a longer genre request', async () => {
		await addFilm(db, 'F1', {
			titleOriginal: 'Plinth Rising',
			genres: ['action film'],
			year: 2001
		});
		await addFilm(db, 'F2', {
			titleOriginal: 'Plinth Falling',
			genres: ['action film'],
			year: 2004
		});
		await addFilm(db, 'F3', { titleOriginal: 'Plinth Dawn', genres: ['alien film'], year: 2008 });
		await addSeries(db, 'S1', 'Plinth Grand Universe', [
			{ filmId: 'F2', ordinal: 2 },
			{ filmId: 'F1', ordinal: 1 },
			{ filmId: 'F3', ordinal: 3 }
		]);
		resetSeriesCache();
		for (const q of ['plinth grand universe movies', 'plinth movies', 'show me the PGU films']) {
			const r = await retrieveCandidates(db, q);
			expect(r.match).toEqual({ kind: 'franchise', name: 'Plinth Grand Universe' });
			expect(ids(r)).toEqual(['F1', 'F2', 'F3']);
		}
		// "alien" is a genre word here, not a request for a series
		expect((await retrieveCandidates(db, 'plinth alien invasion movies')).match.kind).not.toBe(
			'franchise'
		);
	});
});
