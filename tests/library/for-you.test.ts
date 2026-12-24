import { beforeEach, describe, expect, it } from 'vitest';
import { getForYou } from '../../src/lib/server/library/for-you';
import { markWatched, setFavorite, setRating, setWatchlist } from '../../src/lib/server/library';
import { user } from '../../src/lib/server/db/schema';
import type { Db } from '../../src/lib/server/db/types';
import { testDb } from '../helpers/db';
import { addCredit, addFilm, addImage, addPerson, addRelated } from '../catalog/seed';

let db: Db;
const ids = (r: { film: { id: string } }[]) => r.map((x) => x.film.id);

beforeEach(async () => {
	({ db } = await testDb());
	await db.insert(user).values([
		{ id: 'u', name: 'U', email: 'u@x.test' },
		{ id: 'v', name: 'V', email: 'v@x.test' }
	]);
	// Three liked Drama films (two by director D1), plus candidates.
	await addPerson(db, 'P1', 'Director One');
	for (const id of ['Q1', 'Q2', 'Q3']) await addFilm(db, id, { genres: ['Drama'] });
	await addCredit(db, 'Q1', 'P1', 'director');
	await addCredit(db, 'Q2', 'P1', 'director');
	await addFilm(db, 'Q10', { genres: ['Drama'] }); // plain genre match
	await addFilm(db, 'Q11', { genres: ['Comedy'] }); // no match
	await addFilm(db, 'Q12', { genres: ['Comedy'] }); // director match only
	await addCredit(db, 'Q12', 'P1', 'director');
	await addFilm(db, 'Q13', { genres: ['Drama'], tier: 'C' });
	await addFilm(db, 'Q14', { genres: ['Drama'], tier: 'B' });
	await addFilm(db, 'Q15', { genres: ['Drama'], mature: true });
	await addImage(db, 'Q10', 'poster');
});

const likeThree = async (u = 'u') => {
	await setFavorite(db, u, 'Q1', true);
	await setRating(db, u, 'Q2', 9);
	await markWatched(db, u, 'Q3');
	await setRating(db, u, 'Q3', 8);
};

describe('getForYou', () => {
	it('gives a new or thin account no shelf', async () => {
		expect(await getForYou(db, 'u')).toEqual([]);
		await setFavorite(db, 'u', 'Q1', true);
		await setWatchlist(db, 'u', 'Q10', true); // watchlist alone carries no signal
		await setRating(db, 'u', 'Q2', 9);
		expect(await getForYou(db, 'u')).toEqual([]);
	});

	it('recommends with a reason, excludes watched/tier B/C/mature, and carries a same-origin poster', async () => {
		await likeThree();
		const out = await getForYou(db, 'u');
		expect(ids(out).sort()).toEqual(['Q10', 'Q12']);
		expect(ids(out)).not.toEqual(expect.arrayContaining(['Q1', 'Q2', 'Q3', 'Q13', 'Q14', 'Q15']));
		const q12 = out.find((x) => x.film.id === 'Q12')!;
		expect(q12.reason).toMatch(/^More from Director One, because you /);
		expect(out.find((x) => x.film.id === 'Q10')!.reason).toBe('Because you like Drama');
		expect(out.find((x) => x.film.id === 'Q10')!.film.posterUrl).toMatch(/^\/art\//);
		expect(out.every((x) => x.reason.length > 0)).toBe(true);
	});

	it('explains through a related edge from a highly rated film', async () => {
		await likeThree();
		await addRelated(db, 'Q2', 'Q11');
		const out = await getForYou(db, 'u');
		expect(out.find((x) => x.film.id === 'Q11')?.reason).toBe('Because you rated Film 2 highly');
	});

	it('shows mature films only on opt-in', async () => {
		await likeThree();
		expect(ids(await getForYou(db, 'u'))).not.toContain('Q15');
		expect(ids(await getForYou(db, 'u', { includeMature: true }))).toContain('Q15');
	});

	it('is per user: another account is unaffected and a watched film leaves the shelf', async () => {
		await likeThree();
		expect(await getForYou(db, 'v')).toEqual([]);
		await markWatched(db, 'u', 'Q10');
		expect(ids(await getForYou(db, 'u'))).not.toContain('Q10');
	});
});
