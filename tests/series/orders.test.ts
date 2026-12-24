import { afterEach, describe, expect, it } from 'vitest';
import { testDb } from '../helpers/db';
import { addFilm, addSeries } from '../catalog/seed';
import * as s from '../../src/lib/server/db/schema';
import { importSeriesOrders, parseSeriesOrdersCsv } from '../../src/lib/server/series/orders';

const HEAD = 'series_id,film_id,ordinal,order_kind,source_url\n';
const SOURCE = 'https://www.wikidata.org/wiki/Q1';

describe('series order CSV', () => {
	it('accepts cited release and story orders while rejecting malformed rows', () => {
		const parsed = parseSeriesOrdersCsv(
			`${HEAD}Q10,Q1,1,release,${SOURCE}\nQ11,Q2,1,story,${SOURCE}\nQ12,Q3,0,release,${SOURCE}\n`
		);
		expect(parsed.rows.map((row) => [row.seriesId, row.orderKind])).toEqual([
			['Q10', 'release'],
			['Q11', 'story']
		]);
		expect(parsed.rejected).toEqual([{ line: 4, why: 'ordinal must be a positive integer' }]);
	});
});

describe('importSeriesOrders', () => {
	let close: (() => Promise<void>) | undefined;
	afterEach(async () => void (await close?.()));

	it('verifies complete release and story orders for the same franchise', async () => {
		const t = await testDb();
		close = t.close;
		await addFilm(t.db, 'Q1');
		await addFilm(t.db, 'Q2');
		await addSeries(t.db, 'Q10', 'Trilogy', [{ filmId: 'Q1' }]);
		const rows = parseSeriesOrdersCsv(
			`${HEAD}Q10,Q1,1,release,${SOURCE}\nQ10,Q2,2,release,${SOURCE}\nQ10,Q2,1,story,${SOURCE}\nQ10,Q1,2,story,${SOURCE}\n`
		).rows;
		expect(await importSeriesOrders(t.db, rows)).toEqual({ imported: 4, skipped: [] });
		expect(
			(await t.db.select().from(s.seriesMembers))
				.sort((a, b) => (a.ordinal ?? 0) - (b.ordinal ?? 0))
				.map((m) => [m.ordinal, m.verified, m.storyOrdinal])
		).toEqual([
			[1, true, 2],
			[2, true, 1]
		]);
	});

	it('refuses an order that omits a stored member', async () => {
		const t = await testDb();
		close = t.close;
		await addFilm(t.db, 'Q1');
		await addFilm(t.db, 'Q2');
		await addSeries(t.db, 'Q10', 'Trilogy', [{ filmId: 'Q1' }, { filmId: 'Q2' }]);
		const rows = parseSeriesOrdersCsv(`${HEAD}Q10,Q1,1,release,${SOURCE}\n`).rows;
		expect(await importSeriesOrders(t.db, rows)).toEqual({
			imported: 0,
			skipped: [
				{ seriesId: 'Q10', why: 'series or film missing, or CSV and stored members disagree' }
			]
		});
	});

	it('does not partly apply a story order containing a film outside the series', async () => {
		const t = await testDb();
		close = t.close;
		await addFilm(t.db, 'Q1');
		await addFilm(t.db, 'Q2');
		await addSeries(t.db, 'Q10', 'Trilogy', [{ filmId: 'Q1' }]);
		const rows = parseSeriesOrdersCsv(
			`${HEAD}Q10,Q1,1,story,${SOURCE}\nQ10,Q2,2,story,${SOURCE}\n`
		).rows;
		expect((await importSeriesOrders(t.db, rows)).imported).toBe(0);
		expect((await t.db.select().from(s.seriesMembers))[0].storyOrdinal).toBeNull();
	});
});
