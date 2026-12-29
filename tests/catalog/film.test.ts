import { afterAll, describe, expect, it } from 'vitest';
import { getFilm } from '../../src/lib/server/catalog';
import * as s from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import {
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
await addFilm(db, 'Q11', { mature: true, src: { sitelinks: { value: 40 } } });
await addPerson(db, 'P1', 'Director One');
await addPerson(db, 'P2', 'Actor Two');
await addCredit(db, 'Q1', 'P2', 'cast', 1);
await addCredit(db, 'Q1', 'P1', 'director');
await addImage(db, 'Q1', 'poster');
await addImage(db, 'Q1', 'backdrop');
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
await addRelated(db, 'Q1', 'Q11', 7);

const opts = {};

describe('getFilm', () => {
	it('returns detail with credits, images and provenance', async () => {
		const f = await getFilm(db, 'Q1', opts);
		expect(f).toMatchObject({
			id: 'Q1',
			title: 'Film 1',
			posterUrl: '/art/Q1/poster',
			backdropUrl: '/art/Q1/backdrop',
			sources: { year: 'wikidata' }
		});
		expect(f?.credits.directors.map((p) => p.name)).toEqual(['Director One']);
		expect(f?.credits.cast.map((p) => p.name)).toEqual(['Actor Two']);
	});
	it('leaves watched titles out of the related row, before its limit, and only there', async () => {
		await addFilm(db, 'Q500');
		for (let i = 501; i <= 520; i++) {
			await addFilm(db, `Q${i}`);
			await addRelated(db, 'Q500', `Q${i}`, 1000 - i);
		}
		await db.insert(s.user).values({ id: 'seen', name: 'S', email: 's@x.test' });
		await db.insert(s.watchEvents).values([
			{ userId: 'seen', filmId: 'Q501' },
			{ userId: 'seen', filmId: 'Q1' }
		]);
		const related = async (hideWatchedBy?: string) =>
			(await getFilm(db, 'Q500', { hideWatchedBy }))!.related.map((f) => f.id);
		expect(await related()).toHaveLength(18);
		expect(await related('seen')).toHaveLength(18);
		expect((await related('seen'))[0]).toBe('Q502');
		// The title itself still opens, and a series still lists it.
		const two = await getFilm(db, 'Q2', { hideWatchedBy: 'seen' });
		expect(two!.series!.members.map((m) => m.id)).toContain('Q1');
	});
	it('returns null for an unknown id and for tier C unless admin', async () => {
		expect(await getFilm(db, 'nope', opts)).toBeNull();
		expect(await getFilm(db, 'Q9', opts)).toBeNull();
		expect((await getFilm(db, 'Q9', { ...opts, allowTierC: true }))?.id).toBe('Q9');
	});
	it('shows a trailer only when validated within 30 days and official/filmmaker', async () => {
		expect((await getFilm(db, 'Q1', opts))?.trailers).toEqual([
			{ videoId: 'v-Q1', status: 'official', channel: null }
		]);
		expect((await getFilm(db, 'Q2', opts))?.trailers).toEqual([]); // stale
		expect((await getFilm(db, 'Q3', opts))?.trailers).toEqual([]); // never validated
		expect((await getFilm(db, 'Q4', opts))?.trailers).toEqual([]); // unverified
		expect((await getFilm(db, 'Q5', opts))?.trailers[0]?.status).toBe('filmmaker');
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
	it('lists related films by score: tier C and unvouched mature films are left out, a widely documented mature film is not', async () => {
		expect((await getFilm(db, 'Q1', opts))?.related.map((r) => r.id)).toEqual(['Q11', 'Q2', 'Q3']);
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
