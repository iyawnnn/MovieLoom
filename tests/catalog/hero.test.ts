import { afterAll, describe, expect, it } from 'vitest';
import { getHeroDetails } from '../../src/lib/server/catalog/hero';
import { testDb } from '../helpers/db';
import { addCredit, addFilm, addPerson } from './seed';

const { db, close } = await testDb();
afterAll(close);

describe('getHeroDetails', () => {
	it('gives a clipped overview and the top-billed cast, with the full cast count', async () => {
		await addFilm(db, 'Q1', { synopsis: 'x'.repeat(300) });
		await addFilm(db, 'Q2', { synopsis: null });
		for (let i = 1; i <= 6; i++) {
			await addPerson(db, `P${i}`, `Actor ${i}`);
			await addCredit(db, 'Q1', `P${i}`, 'cast', 7 - i); // P6 is billed first
		}
		await addPerson(db, 'D1', 'Director One');
		await addCredit(db, 'Q1', 'D1', 'director');

		const d = await getHeroDetails(db, ['Q1', 'Q2']);
		expect(d.Q1.overview).toHaveLength(241); // 240 characters and the ellipsis
		expect(d.Q1.overview!.endsWith('…')).toBe(true);
		expect(d.Q1.cast).toEqual(['Actor 6', 'Actor 5', 'Actor 4', 'Actor 3']);
		expect(d.Q1.castTotal).toBe(6);
		expect(d.Q2).toEqual({ overview: null, cast: [], castTotal: 0 });
		expect(await getHeroDetails(db, [])).toEqual({});
	});
});
