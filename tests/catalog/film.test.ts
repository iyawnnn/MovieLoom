import { afterAll, describe, expect, it } from 'vitest';
import { getFilm } from '../../src/lib/server/catalog';
import { testDb } from '../helpers/db';
import {
	BASE,
	addCanon,
	addCredit,
	addFilm,
	addImage,
	addPerson,
	addRelated,
	addSeries,
	addTrailer,
	daysAgo
} from './seed';

const { db, close } = await testDb();
afterAll(close);

for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) await addFilm(db, `Q${n}`, { src: { year: 'wikidata' } });
await addFilm(db, 'Q9', { tier: 'C' });
await addFilm(db, 'Q10', { mature: true });
await addPerson(db, 'P1', 'Director One');
await addPerson(db, 'P2', 'Actor Two');
await addCredit(db, 'Q1', 'P2', 'cast', 1);
await addCredit(db, 'Q1', 'P1', 'director');
await addImage(db, 'Q1', 'poster', 'p/q1.jpg');
await addImage(db, 'Q1', 'backdrop', 'b/q1.jpg');
await addTrailer(db, 'Q1', 'official', daysAgo(2));
await addTrailer(db, 'Q2', 'official', daysAgo(31));
await addTrailer(db, 'Q3', 'official', null);
await addTrailer(db, 'Q4', 'unverified', daysAgo(1));
await addTrailer(db, 'Q5', 'filmmaker', daysAgo(29));
await addSeries(db, 'S1', 'Series One', [
	{ filmId: 'Q1', ordinal: 1 },
	{ filmId: 'Q2', ordinal: 2 }
]);
await addSeries(db, 'S2', 'Series Two', [{ filmId: 'Q6' }, { filmId: 'Q7' }]);
await addRelated(db, 'Q1', 'Q2', 5);
await addRelated(db, 'Q1', 'Q9', 9);
await addRelated(db, 'Q1', 'Q10', 8);
await addRelated(db, 'Q1', 'Q3', 1);

const opts = { imageBase: BASE };

describe('getFilm', () => {
	it('returns detail with credits, images and provenance', async () => {
		const f = await getFilm(db, 'Q1', opts);
		expect(f).toMatchObject({
			id: 'Q1',
			title: 'Film 1',
			posterUrl: `${BASE}/p/q1.jpg`,
			backdropUrl: `${BASE}/b/q1.jpg`,
			sources: { year: 'wikidata' }
		});
		expect(f?.credits.directors.map((p) => p.name)).toEqual(['Director One']);
		expect(f?.credits.cast.map((p) => p.name)).toEqual(['Actor Two']);
	});
	it('returns null for an unknown id and for tier C unless admin', async () => {
		expect(await getFilm(db, 'nope', opts)).toBeNull();
		expect(await getFilm(db, 'Q9', opts)).toBeNull();
		expect((await getFilm(db, 'Q9', { ...opts, allowTierC: true }))?.id).toBe('Q9');
	});
	it('shows a trailer only when validated within 30 days and official/filmmaker', async () => {
		expect((await getFilm(db, 'Q1', opts))?.trailer).toEqual({
			videoId: 'v-Q1',
			status: 'official'
		});
		expect((await getFilm(db, 'Q2', opts))?.trailer).toBeNull(); // stale
		expect((await getFilm(db, 'Q3', opts))?.trailer).toBeNull(); // never validated
		expect((await getFilm(db, 'Q4', opts))?.trailer).toBeNull(); // unverified
		expect((await getFilm(db, 'Q5', opts))?.trailer?.status).toBe('filmmaker');
	});
	it('orders verified series members by ordinal', async () => {
		const s = (await getFilm(db, 'Q1', opts))?.series;
		expect(s?.name).toBe('Series One');
		expect(s?.members.map((m) => [m.id, m.ordinal])).toEqual([
			['Q1', 1],
			['Q2', 2]
		]);
	});
	it('gives unverified series members no ordinal, listed by year', async () => {
		const s = (await getFilm(db, 'Q6', opts))?.series;
		expect(s?.members.map((m) => m.ordinal)).toEqual([null, null]);
		expect(s?.members.map((m) => m.year)).toEqual([2000, 2000]);
	});
	it('has no series info for a standalone film', async () => {
		expect((await getFilm(db, 'Q8', opts))?.series).toBeNull();
	});
	it('lists related films by score, excluding tier C and (by default) mature', async () => {
		expect((await getFilm(db, 'Q1', opts))?.related.map((r) => r.id)).toEqual(['Q2', 'Q3']);
		const withMature = await getFilm(db, 'Q1', { ...opts, includeMature: true });
		expect(withMature?.related.map((r) => r.id)).toEqual(['Q10', 'Q2', 'Q3']);
	});
	it('exposes canon status as a reason when the film is canon', async () => {
		await addCanon(db, 'Q8', 'Source-listed');
		expect((await getFilm(db, 'Q8', opts))?.canon).toEqual({
			reason: 'Source-listed',
			sourceUrl: 'https://example.test/canon'
		});
		expect((await getFilm(db, 'Q7', opts))?.canon).toBeNull();
	});
});
