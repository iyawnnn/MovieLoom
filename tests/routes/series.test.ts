import { afterAll, describe, expect, it } from 'vitest';
import { getSeries, listSeries } from '../../src/routes/series/queries';
import { testDb } from '../helpers/db';
import { addFilm, addSeries } from '../catalog/seed';
import { seriesMembers } from '../../src/lib/server/db/schema';

const { db, close } = await testDb();
afterAll(close);

for (const n of [1, 2, 3, 4]) await addFilm(db, `Q${n}`, { year: 1990 + n });
await addFilm(db, 'Q5', { tier: 'C' });
await addSeries(db, 'S1', 'Series One', [
	{ filmId: 'Q2', ordinal: 2 },
	{ filmId: 'Q1', ordinal: 1 }
]);
await addSeries(db, 'S2', 'Series Two', [{ filmId: 'Q4' }, { filmId: 'Q3' }, { filmId: 'Q5' }]);

describe('series queries', () => {
	it('lists series with member and verified counts, hiding tier C', async () => {
		const list = await listSeries(db, {});
		expect(list.map((s) => [s.id, s.count, s.verified])).toEqual([
			['S1', 2, 2],
			['S2', 2, 0]
		]);
	});
	it('orders verified steps by ordinal with a source, then unverified by year', async () => {
		const s = await getSeries(db, 'S1', {});
		expect(s?.complete).toBe(true);
		expect(s?.members.map((m) => [m.film.id, m.ordinal, m.sourceUrl])).toEqual([
			['Q1', 1, 'https://example.test/order'],
			['Q2', 2, 'https://example.test/order']
		]);
		const u = await getSeries(db, 'S2', {});
		expect(u?.complete).toBe(false);
		expect(u?.members[0].storyOrdinal).toBeNull();
		expect(u?.members.map((m) => [m.film.id, m.ordinal])).toEqual([
			['Q3', null],
			['Q4', null]
		]);
	});
	it('returns null for an unknown series', async () => {
		expect(await getSeries(db, 'nope', {})).toBeNull();
		expect(seriesMembers).toBeDefined();
	});
});
