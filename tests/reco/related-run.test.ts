import { afterAll, describe, expect, it } from 'vitest';
import * as s from '../../src/lib/server/db/schema';
import { refreshRelated } from '../../src/lib/server/reco/related-run';
import { testDb } from '../helpers/db';

const { db, close } = await testDb();
afterAll(close);

describe('refreshRelated', () => {
	it('links films that share a director and genre, never touches tier C, and is idempotent', async () => {
		await db.insert(s.films).values([
			{ id: 'Q1', titleOriginal: 'One', tier: 'A', genres: ['drama'] },
			{ id: 'Q2', titleOriginal: 'Two', tier: 'B', genres: ['drama'] },
			{ id: 'Q3', titleOriginal: 'Three', tier: 'C', genres: ['drama'] },
			{ id: 'Q4', titleOriginal: 'Four', tier: 'A', genres: ['horror'] }
		]);
		await db.insert(s.people).values({ id: 'P1', name: 'Director' });
		await db.insert(s.credits).values([
			{ filmId: 'Q1', personId: 'P1', role: 'director' },
			{ filmId: 'Q2', personId: 'P1', role: 'director' },
			{ filmId: 'Q3', personId: 'P1', role: 'director' }
		]);
		const first = await refreshRelated(db);
		expect(first.films).toBe(3);
		const edges = await db.select().from(s.related);
		expect(edges.some((e) => e.filmId === 'Q1' && e.relatedId === 'Q2')).toBe(true);
		expect(edges.some((e) => e.filmId === 'Q3' || e.relatedId === 'Q3')).toBe(false);
		expect(edges.some((e) => e.filmId === 'Q1' && e.relatedId === 'Q4')).toBe(false);
		await refreshRelated(db);
		expect((await db.select().from(s.related)).length).toBe(edges.length);
	});
});
