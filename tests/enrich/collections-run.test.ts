import { afterAll, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import * as s from '../../src/lib/server/db/schema';
import { syncCollections } from '../../src/lib/server/enrich/collections-run';
import type { TmdbCollection } from '../../src/lib/server/enrich/tmdb';
import { addFilm } from '../catalog/seed';
import { testDb } from '../helpers/db';

const { db, close } = await testDb();
afterAll(close);

const held = async (id: string, tmdbId: number, collectionId: number | null, tier = 'A') => {
	await addFilm(db, id, { titleOriginal: id, tmdbId, tier } as never);
	await db.insert(s.filmTmdb).values({
		filmId: id,
		tmdbId,
		voteCount: 1000,
		extras: { releaseDate: null, companies: [], cast: [], collectionId }
	});
};
await held('Q1', 1, 10);
await held('Q2', 2, 10);
await held('Q3', 3, null);
await held('Q4', 4, 99, 'C'); // hidden films lead nowhere
await held('Q5', 5, 20);

const part = (id: number, over = {}) => ({
	id,
	title: `Part ${id}`,
	release_date: '2010-01-01',
	vote_count: 5000,
	popularity: 9,
	adult: false,
	...over
});
let asked: number[] = [];
let store: Record<number, TmdbCollection> = {};
const imports: number[] = [];
const rig = (now = '2026-12-27T00:00:00Z') => ({
	tmdb: {
		collection: (id: number) => {
			asked.push(id);
			return Promise.resolve(
				store[id]
					? { kind: 'found' as const, collection: store[id] }
					: { kind: 'not_found' as const }
			);
		},
		details: (id: number) => {
			imports.push(id);
			return Promise.resolve({
				kind: 'found' as const,
				movie: {
					id,
					title: `Part ${id}`,
					release_date: '2010-01-01',
					adult: id === 8,
					vote_count: 5000,
					belongs_to_collection: { id: 10 }
				}
			});
		}
	},
	now: () => new Date(now)
});
const members = async (id: number) =>
	(
		await db
			.select({ t: s.collectionMembers.tmdbId })
			.from(s.collectionMembers)
			.where(eq(s.collectionMembers.collectionId, id))
	)
		.map((r) => r.t)
		.sort((a, b) => a - b);

it('discovers collections from held films, keeps members current and never keeps an adult one', async () => {
	store = {
		10: {
			id: 10,
			name: 'Saga Collection',
			parts: [part(1), part(2), part(5, { adult: true }), part(6, { vote_count: 3 })]
		}
	};
	const st = await syncCollections(db, rig());
	expect(asked.sort()).toEqual([10, 20]);
	expect(st).toMatchObject({ due: 2, saved: 1, gone: 1, imported: 0, stoppedBy: null });
	expect(await members(10)).toEqual([1, 2, 6]);
	// A film we hold that TMDB now flags adult is hidden everywhere, not only left out here.
	const [q5] = await db.select({ tier: s.films.tier }).from(s.films).where(eq(s.films.id, 'Q5'));
	expect(q5.tier).toBe('C');
});

it('asks again only when a collection is due, and drops films that left it', async () => {
	asked = [];
	await syncCollections(db, rig());
	expect(asked).toEqual([]);
	store[10] = { ...store[10], parts: [part(1), part(7), part(8)] };
	await syncCollections(db, rig('2027-03-01T00:00:00Z'));
	expect(asked).toEqual([10]);
	expect(await members(10)).toEqual([1, 7, 8]);
});

it('imports well-known members we lack, within the limit, and unlists one that turns out adult', async () => {
	const st = await syncCollections(db, rig(), { maxImports: 5 });
	expect(imports.sort()).toEqual([7, 8]);
	expect(st.imported).toBe(1);
	expect(await members(10)).toEqual([1, 7]);
	const [f] = await db.select({ id: s.films.id }).from(s.films).where(eq(s.films.tmdbId, 7));
	expect(f.id).toBe('T7');
});
