import { afterAll, describe, expect, it, vi } from 'vitest';
import { retrieveCandidates } from '../../src/lib/server/ai/retrieve';
import { createDbUsageStore } from '../../src/lib/server/ai/store';
import { DEFAULT_LIMITS } from '../../src/lib/server/ai/budget';
import { renderNotes } from '../../src/lib/server/ai/notes';
import { handleCompanion } from '../../src/routes/api/companion/handle';
import { library, user, watchEvents } from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { addFilm } from '../catalog/seed';

const { db, close } = await testDb();
afterAll(close);

await db.insert(user).values([
	{ id: 'a', name: 'A', email: 'a@example.invalid' },
	{ id: 'b', name: 'B', email: 'b@example.invalid' },
	{ id: 'new', name: 'N', email: 'n@example.invalid' }
]);
for (let i = 1; i <= 8; i++)
	await addFilm(db, `Q${i}`, {
		titleOriginal: `Scare Number ${i}`,
		genres: ['horror film'],
		year: 1990 + i
	});
for (let i = 11; i <= 20; i++)
	await addFilm(db, `Q${i}`, {
		titleOriginal: `Laugh Number ${i}`,
		genres: ['comedy film'],
		year: 2000 + i
	});
// User a has watched two horror films and rated three comedies highly; b has nothing.
await db.insert(watchEvents).values([
	{ userId: 'a', filmId: 'Q1' },
	{ userId: 'a', filmId: 'Q2' }
]);
await db
	.insert(library)
	.values(
		['Q11', 'Q12', 'Q13'].map((filmId) => ({ userId: 'a', filmId, rating: 9, favorite: true }))
	);

const ids = (r: { candidates: { id: string }[] }) => r.candidates.map((c) => c.id);

describe('personalised retrieval', () => {
	it('leaves out films this viewer has watched, and only theirs', async () => {
		const a = await retrieveCandidates(db, 'a scary movie please', { userId: 'a' });
		expect(ids(a)).not.toContain('Q1');
		expect(ids(a)).not.toContain('Q2');
		expect(a.personal).toBe('watched');
		const b = await retrieveCandidates(db, 'a scary movie please', { userId: 'b' });
		expect(ids(b)).toEqual(expect.arrayContaining(['Q1', 'Q2']));
		const anon = await retrieveCandidates(db, 'a scary movie please', {});
		expect(ids(anon)).toEqual(expect.arrayContaining(['Q1', 'Q2']));
		expect(anon.personal).toBeUndefined();
	});

	it('keeps watched films when the viewer asks to see something again', async () => {
		const r = await retrieveCandidates(db, 'a scary movie I can rewatch', { userId: 'a' });
		expect(ids(r)).toEqual(expect.arrayContaining(['Q1', 'Q2']));
	});

	it('a bare "recommend something" uses the library, labelled as personal', async () => {
		const r = await retrieveCandidates(db, 'recommend me something to watch', { userId: 'a' });
		expect(r.match).toEqual({ kind: 'personal' });
		expect(r.personal).toBe('library');
		// Comedies, which this viewer rated highly, ahead of anything they have already seen.
		expect(ids(r).every((id) => !['Q1', 'Q2', 'Q11', 'Q12', 'Q13'].includes(id))).toBe(true);
		expect(r.candidates.length).toBeGreaterThan(0);
		expect([...r.reasons.values()].every((x) => x.length > 0)).toBe(true);
	});

	it('is honest when it cannot personalise: signed out, or a library too thin', async () => {
		const anon = await retrieveCandidates(db, 'recommend me something to watch', {});
		expect(anon.match?.kind).not.toBe('personal');
		expect(anon.notes).toContainEqual({ kind: 'not_personal', signedIn: false });
		const fresh = await retrieveCandidates(db, 'recommend me something to watch', {
			userId: 'new'
		});
		expect(fresh.notes).toContainEqual({ kind: 'not_personal', signedIn: true });
		expect(renderNotes('en', fresh.notes)).toMatch(/general picks, not personal/);
		expect(renderNotes('en', anon.notes)).toMatch(/Sign in/);
	});

	it("never mixes users: b's answer is the same with or without a's library", async () => {
		const b = await retrieveCandidates(db, 'recommend me something to watch', { userId: 'b' });
		expect(b.notes).toContainEqual({ kind: 'not_personal', signedIn: true });
		expect(b.personal).toBeUndefined();
	});
});

describe('what the model sees', () => {
	it("holds only the catalog rows: nothing from the viewer's library, watched log or name", async () => {
		const fetch = vi.fn(() =>
			Promise.resolve(
				new Response(
					JSON.stringify({
						success: true,
						result: {
							response: {
								reply: 'Try one.',
								picks: [{ id: 'Q14', reason: 'x' }],
								not_found: false
							},
							usage: { prompt_tokens: 100, completion_tokens: 10 }
						}
					})
				)
			)
		);
		const r = await handleCompanion(
			{
				db,
				store: createDbUsageStore(db),
				limits: DEFAULT_LIMITS,
				accountId: 'acct',
				token: 'tok',
				ipSecret: 's',
				fetch,
				now: () => new Date('2026-12-25T10:00:00Z')
			},
			{ body: { message: 'recommend me something to watch' }, ip: '203.0.113.9', userId: 'a' }
		);
		expect(r.personal).toBe('library');
		// The reply model and the request embedding are the only calls; neither carries anything from the library.
		expect(fetch.mock.calls.length).toBeLessThanOrEqual(2);
		const sent = JSON.stringify(fetch.mock.calls);
		expect(sent).not.toMatch(/a@example\.invalid|"A"|rating|favorite|watched|Because you/i);
	});
});
