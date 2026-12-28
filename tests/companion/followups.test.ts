// The companion turn across a conversation: "more" costs no AI turn, counts are honoured, the resolved intent is
// carried by the client, and a change of subject starts clean.
import { afterAll, describe, expect, it, vi } from 'vitest';
import { createDbUsageStore } from '../../src/lib/server/ai/store';
import { DEFAULT_LIMITS } from '../../src/lib/server/ai/budget';
import { handleCompanion, type CompanionEnv } from '../../src/routes/api/companion/handle';
import { usage } from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { addFilm } from '../catalog/seed';

const { db, close } = await testDb();
afterAll(close);
for (let i = 1; i <= 14; i++)
	await addFilm(db, `H${i}`, {
		titleOriginal: `Night Shift ${i}`,
		genres: ['horror film'],
		year: 1980 + i
	});
await addFilm(db, 'C1', { titleOriginal: 'Laugh Track', genres: ['comedy film'], year: 1999 });

// AI is on and every call is counted: the point is that these turns make none.
const aiCalls = vi.fn(() => Promise.reject(new Error('AI must not be called')));
const env = (): CompanionEnv => ({
	db,
	store: createDbUsageStore(db),
	limits: { ...DEFAULT_LIMITS, enabled: true },
	accountId: 'acct',
	token: 'tok',
	ipSecret: 's',
	fetch: aiCalls,
	now: () => new Date('2026-12-24T10:00:00Z')
});
const ask = (body: Record<string, unknown>) => handleCompanion(env(), { body, ip: '203.0.113.9' });

describe('"more" and "show more"', () => {
	it('answers from the catalog without an AI turn, keeps the topic and never repeats a film', async () => {
		const first = await ask({ message: 'horror movies' });
		const shown = first.picks.map((p) => p.film.id);
		expect(shown.length).toBeLessThanOrEqual(6);
		expect(first.hasMore).toBe(true);
		aiCalls.mockClear();
		const more = await ask({ message: 'more', intent: first.intent, shown });
		expect(aiCalls).not.toHaveBeenCalled();
		expect(more.mode).toBe('catalog');
		expect(more.picks.length).toBeGreaterThan(0);
		expect(more.picks.every((p) => p.film.genres.includes('horror film'))).toBe(true);
		expect(more.picks.some((p) => shown.includes(p.film.id))).toBe(false);
	});
	it('honours "give me three more"', async () => {
		const first = await ask({ message: 'horror movies' });
		const more = await ask({
			message: 'give me three more',
			intent: first.intent,
			shown: first.picks.map((p) => p.film.id)
		});
		expect(more.picks).toHaveLength(3);
	});
	it('keeps going across several "more" turns without losing the topic', async () => {
		let intent: Record<string, unknown> | undefined;
		const seen = new Set<string>();
		for (const message of ['horror movies', 'more', 'more']) {
			const r = await ask({ message, intent, shown: [...seen] });
			for (const p of r.picks) {
				expect(seen.has(p.film.id)).toBe(false);
				seen.add(p.film.id);
			}
			intent = r.intent;
		}
		expect(seen.size).toBeGreaterThan(6);
		expect([...seen].every((id) => id.startsWith('H'))).toBe(true);
	});
	it('reads the same request to its end, never loosens it, says when it is done and spends no AI turn', async () => {
		for (let i = 1; i <= 7; i++)
			await addFilm(db, `W${i}`, {
				titleOriginal: `Dusty Trail ${i}`,
				genres: ['western film', 'war film'],
				year: 1950 + i
			});
		for (let i = 1; i <= 5; i++)
			await addFilm(db, `V${i}`, {
				titleOriginal: `Lone Rider ${i}`,
				genres: ['western film'],
				year: 1960 + i
			});
		const e = env();
		const go = (message: string, shown: string[], intent?: unknown) =>
			handleCompanion(e, { body: { message, shown, intent }, ip: '203.0.113.77' });
		const first = await go('western war movies', []);
		const turns = async () =>
			(await db.select().from(usage)).filter((u) => !u.scope.startsWith('embed'));
		const before = await turns();
		aiCalls.mockClear();
		const seen = first.picks.map((p) => p.film.id);
		let r = first;
		for (let i = 0; i < 5 && r.hasMore; i++) {
			r = await go('western war movies, more', seen, r.intent);
			for (const p of r.picks) expect(seen).not.toContain(p.film.id);
			seen.push(...r.picks.map((p) => p.film.id));
		}
		// All seven that are both; none of the five that are only westerns.
		expect([...seen].sort()).toEqual(['W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'W7']);
		const done = await go('western war movies, more', seen, r.intent);
		expect(done).toMatchObject({
			picks: [],
			mode: 'catalog',
			reply: 'That is every match in the MovieLoom catalog.'
		});
		expect(done.hasMore).toBeUndefined();
		expect(aiCalls).not.toHaveBeenCalled();
		expect(await turns()).toEqual(before);
	});
	it('a request that matched nothing in particular has no "more", and still costs no AI turn', async () => {
		aiCalls.mockClear();
		const r = await ask({ message: 'Night Shft zzqx, more', shown: ['H1'] });
		expect(r.mode).toBe('catalog');
		expect(aiCalls).not.toHaveBeenCalled();
	});
	it('returns a bounded intent only: whitelisted keys, nothing transient', async () => {
		const r = await ask({ message: 'give me five more horror movies' });
		expect(Object.keys(r.intent ?? {}).sort()).toEqual(['genres', 'medium']);
	});
});

describe('changing the subject', () => {
	it('"let\'s discuss a different movie" asks what is next, with no search and no AI turn', async () => {
		aiCalls.mockClear();
		const r = await ask({
			message: "Let's discuss a different movie",
			intent: { genres: ['horror'] }
		});
		expect(r.picks).toEqual([]);
		expect(r.intent).toEqual({});
		expect(r.reply).toMatch(/Which movie/);
		expect(aiCalls).not.toHaveBeenCalled();
	});
	it('"surprise me" gives films and a different set each turn', async () => {
		const a = await ask({ message: 'surprise me', shown: [] });
		const b = await ask({ message: 'surprise me', shown: a.picks.map((p) => p.film.id) });
		expect(a.picks.length).toBeGreaterThan(0);
		expect(a.picks.map((p) => p.film.id)).not.toEqual(b.picks.map((p) => p.film.id));
	});
	it('refuses a tampered intent instead of passing it on', async () => {
		const r = await ask({
			message: 'more',
			intent: { countries: ["x'); drop table films;--"], genres: ['horror'], evil: 1 }
		});
		expect(r.intent).toEqual({ genres: ['horror'] });
	});
});
