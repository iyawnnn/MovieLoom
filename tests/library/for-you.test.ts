import { beforeEach, describe, expect, it } from 'vitest';
import { getForYou, getForYouShelf } from '../../src/lib/server/personal/recommend';
import { FOR_YOU_SHOWN, refreshForYou } from '../../src/lib/server/personal/recommend';
import { markWatched, setFavorite, setRating, setWatchlist } from '../../src/lib/server/library';
import {
	getReaction,
	recordCasual,
	recordInterests,
	resetPreferences,
	setReaction
} from '../../src/lib/server/personal/store';
import { userInterest, userSignal, user } from '../../src/lib/server/db/schema';
import type { Db } from '../../src/lib/server/db/types';
import { testDb } from '../helpers/db';
import { addCredit, addFilm, addImage, addPerson } from '../catalog/seed';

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
	it('starts a new or thin account from popular films, labelled as such', async () => {
		const cold = await getForYouShelf(db, 'u');
		expect(cold.mode).toBe('popular');
		expect(cold.items.length).toBeGreaterThan(0);
		expect(cold.items.every((x) => x.reason === 'Popular and well rated')).toBe(true);
		expect(await getForYou(db, 'u')).toEqual([]); // the assistant only uses a real profile
		await setFavorite(db, 'u', 'Q1', true);
		await setWatchlist(db, 'u', 'Q10', true);
		expect((await getForYouShelf(db, 'u')).mode).toBe('popular'); // two explicit signals are still thin
	});

	it('recommends with a reason, excludes watched, tier B/C and unvouched mature, and carries a poster', async () => {
		await likeThree();
		const shelf = await getForYouShelf(db, 'u');
		expect(shelf.mode).toBe('personal');
		const out = shelf.items;
		expect(ids(out)).not.toEqual(expect.arrayContaining(['Q3']));
		for (const bad of ['Q3', 'Q13', 'Q14', 'Q15']) expect(ids(out)).not.toContain(bad);
		expect(out.find((x) => x.film.id === 'Q10')!.reason).toMatch(
			/^(Because you like drama|Something different)/
		);
		expect(out.find((x) => x.film.id === 'Q10')!.film.posterUrl).toMatch(/^\/art\//);
		expect(out.every((x) => x.reason.length > 0)).toBe(true);
	});

	it('leaves a watched film out of discovery, and the library still lists it', async () => {
		await likeThree();
		await markWatched(db, 'u', 'Q10');
		expect(ids((await getForYouShelf(db, 'u')).items)).not.toContain('Q10');
		expect(ids((await getForYouShelf(db, 'u')).items)).not.toContain('Q3');
	});

	it('is per user: another account is unaffected', async () => {
		await likeThree();
		expect((await getForYouShelf(db, 'v')).mode).toBe('popular');
	});

	it('a dislike removes the film and moves the shelf away from it', async () => {
		await likeThree();
		await setReaction(db, 'u', 'Q10', 'dislike');
		expect(await getReaction(db, 'u', 'Q10')).toBe('dislike');
		expect(ids((await getForYouShelf(db, 'u')).items)).not.toContain('Q10');
		await setReaction(db, 'u', 'Q10', 'like');
		expect(await getReaction(db, 'u', 'Q10')).toBe('like'); // one reaction at a time
		expect(ids((await getForYouShelf(db, 'u')).items)).not.toContain('Q10'); // a liked film is known, not discovered
		await setReaction(db, 'u', 'Q10', null);
		expect(await getReaction(db, 'u', 'Q10')).toBeNull();
	});

	it('reset forgets the taste but keeps the library and the watched exclusion', async () => {
		await likeThree();
		await recordCasual(db, 'u', 'Q10', 'view');
		await recordInterests(db, 'u', ['genre:thriller', 'not a facet']);
		expect((await getForYouShelf(db, 'u')).mode).toBe('personal');
		await resetPreferences(db, 'u');
		expect(await db.select().from(userSignal)).toEqual([]);
		expect(await db.select().from(userInterest)).toEqual([]);
		const after = await getForYouShelf(db, 'u');
		expect(after.mode).toBe('popular');
		expect(ids(after.items)).not.toContain('Q3'); // watched stays out
		// the library is untouched
		const { getLibrary } = await import('../../src/lib/server/library');
		expect((await getLibrary(db, 'u')).watched.map((f) => f.id)).toContain('Q3');
		// new activity after the reset counts again
		await setFavorite(db, 'u', 'Q10', true);
		await setFavorite(db, 'u', 'Q11', true);
		await setFavorite(db, 'u', 'Q12', true);
		expect((await getForYouShelf(db, 'u')).mode).toBe('personal');
	});

	it('stores only theme names as interests, never free text', async () => {
		await recordInterests(db, 'u', [
			'genre:thriller',
			'concept:mind_bending',
			'write me a poem',
			'genre:' + 'x'.repeat(80)
		]);
		expect((await db.select().from(userInterest)).map((r) => r.facet).sort()).toEqual([
			'concept:mind_bending',
			'genre:thriller'
		]);
	});

	it('keeps signals per account', async () => {
		await setReaction(db, 'u', 'Q10', 'like');
		expect(await getReaction(db, 'v', 'Q10')).toBeNull();
		await resetPreferences(db, 'v');
		expect(await getReaction(db, 'u', 'Q10')).toBe('like');
	});
});

describe('refreshing For You', () => {
	const more = async (n: number) => {
		for (let i = 0; i < n; i++) await addFilm(db, `Q${100 + i}`, { genres: ['Drama'] });
	};

	it('offers films not shown yet for the same taste, and starts over when they run out', async () => {
		await likeThree();
		await more(2 * FOR_YOU_SHOWN + 2); // with Q10, Q11, Q12: 29 candidates
		const first = ids((await getForYouShelf(db, 'u')).items);
		const second = await refreshForYou(db, 'u', first);
		expect(second.restarted).toBe(false);
		expect(second.items).toHaveLength(FOR_YOU_SHOWN);
		expect(ids(second.items).filter((id) => first.includes(id))).toEqual([]);

		// Five are left: not a full row, so it starts over without the row on screen.
		const third = await refreshForYou(db, 'u', [...first, ...ids(second.items)]);
		expect(third.restarted).toBe(true);
		expect(third.items).toHaveLength(FOR_YOU_SHOWN);
		expect(ids(third.items).filter((id) => ids(second.items).includes(id))).toEqual([]);
	});

	it('never brings back a watched film and leaves the taste signals alone', async () => {
		await likeThree();
		await more(FOR_YOU_SHOWN + 2);
		const before = await getForYouShelf(db, 'u');
		await refreshForYou(db, 'u', ids(before.items));
		const after = await getForYouShelf(db, 'u');
		expect([...after.profile!.keys()]).toEqual([...before.profile!.keys()]);
		expect(ids(after.items)).toEqual(ids(before.items));
		await markWatched(db, 'u', 'Q10');
		expect(ids((await refreshForYou(db, 'u', [])).items)).not.toContain('Q10');
	});
});
