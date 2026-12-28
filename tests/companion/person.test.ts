import { afterAll, describe, expect, it } from 'vitest';
import { retrieveCandidates } from '../../src/lib/server/ai/retrieve';
import { testDb } from '../helpers/db';
import { addCredit, addFilm, addPerson } from '../catalog/seed';

const { db, close } = await testDb();
afterAll(close);

await addPerson(db, 'P1', 'Maria Santos');
await addPerson(db, 'P2', 'Jose Reyes');
await addFilm(db, 'Q1', { titleOriginal: 'Alpha', genres: ['drama film'] });
await addFilm(db, 'Q2', { titleOriginal: 'Beta', genres: ['comedy film'] });
await addFilm(db, 'Q3', { titleOriginal: 'Gamma', genres: ['drama film'], mature: true });
await addFilm(db, 'Q4', { titleOriginal: 'Delta', genres: ['drama film'] });
await addCredit(db, 'Q1', 'P1', 'director');
await addCredit(db, 'Q2', 'P1', 'cast');
await addCredit(db, 'Q3', 'P1', 'cast');
await addCredit(db, 'Q4', 'P2', 'director');
// Seeded up front: the label vocabulary is cached per instance.
await addFilm(db, 'Q20', { titleOriginal: 'Ring Story', genres: ['boxing film', 'drama film'] });
await addFilm(db, 'Q21', { titleOriginal: 'Other Story', genres: ['drama film'] });

const ids = (r: { candidates: { id: string }[] }) => r.candidates.map((c) => c.id).sort();

describe('a person named inside a request', () => {
	it.each(['something with Maria Santos', 'Maria Santos movies', 'pelikula ni Maria Santos'])(
		'finds their films for "%s", leaving out unvouched Mature films and other people',
		async (q) => {
			const r = await retrieveCandidates(db, q, {});
			expect(ids(r)).toEqual(['Q1', 'Q2']);
			expect(r.match).toEqual({ kind: 'person', name: 'Maria Santos' });
		}
	);

	it.each(['movies directed by Maria Santos', 'films by maria santos'])(
		'"%s" means the films they made, not those they act in',
		async (q) => {
			const r = await retrieveCandidates(db, q, {});
			expect(ids(r)).toEqual(['Q1']);
			expect(r.match).toEqual({ kind: 'person', name: 'Maria Santos', by: true });
		}
	);

	it('narrows by a genre asked for in the same sentence', async () => {
		const r = await retrieveCandidates(db, 'a comedy with Maria Santos', {});
		expect(ids(r)).toEqual(['Q2']);
	});

	it('ignores an ordinary phrase that is not a name in the catalog', async () => {
		const r = await retrieveCandidates(db, 'a movie with a twist ending', {});
		expect(r.match?.kind).not.toBe('person');
	});
});

describe('words that are genre labels in the catalog itself', () => {
	it('filters on a label word the vocabulary does not list, and does not call it a near miss', async () => {
		const r = await retrieveCandidates(db, 'a good movie about boxing', {});
		expect(ids(r)).toEqual(['Q20']);
		expect(r.notes.some((n) => n.kind === 'nearest')).toBe(false);
	});
	it('offers nothing, rather than any drama, when no title is set there', async () => {
		const r = await retrieveCandidates(db, 'a drama set in venice', {});
		expect(r.candidates).toEqual([]);
		expect(r.notes).toEqual([]);
	});
});
