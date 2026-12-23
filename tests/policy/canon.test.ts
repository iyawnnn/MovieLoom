import { afterEach, describe, expect, it } from 'vitest';
import { testDb } from '../helpers/db';
import * as s from '../../src/lib/server/db/schema';
import { importCanon, parseCanonCsv } from '../../src/lib/server/policy/canon';

const HEAD = 'qid,reason,source_url,mature\n';

describe('parseCanonCsv', () => {
	it('accepts a source-backed row and reads the mature flag', () => {
		const r = parseCanonCsv(
			`${HEAD}Q1,Listed classic,https://en.wikipedia.org/wiki/X,false\nQ2,"Award, listed",https://www.wikidata.org/wiki/Q2,true\n`
		);
		expect(r.rejected).toEqual([]);
		expect(r.rows).toEqual([
			{
				qid: 'Q1',
				reason: 'Listed classic',
				sourceUrl: 'https://en.wikipedia.org/wiki/X',
				mature: false
			},
			{
				qid: 'Q2',
				reason: 'Award, listed',
				sourceUrl: 'https://www.wikidata.org/wiki/Q2',
				mature: true
			}
		]);
	});

	it('rejects rows without a verifiable source, never importing them', () => {
		const r = parseCanonCsv(
			HEAD +
				[
					'Q3,ok,,false', // no source
					'Q4,ok,http://en.wikipedia.org/wiki/X,false', // not https
					'Q5,ok,https://example.com/wiki/X,false', // unknown host
					'Q6,ok,https://evilwikipedia.org/x,false', // look-alike host
					'X7,ok,https://en.wikipedia.org/wiki/X,false', // not a QID
					'Q8,,https://en.wikipedia.org/wiki/X,false', // no reason
					'Q9,ok,https://en.wikipedia.org/wiki/X,maybe' // bad flag
				].join('\n')
		);
		expect(r.rows).toEqual([]);
		expect(r.rejected.map((x) => x.line)).toEqual([2, 3, 4, 5, 6, 7, 8]);
	});
});

describe('importCanon', () => {
	let close: (() => Promise<void>) | undefined;
	afterEach(async () => void (await close?.()));

	it('imports only rows whose film exists and is idempotent', async () => {
		const t = await testDb();
		close = t.close;
		await t.db.insert(s.films).values({ id: 'Q1', titleOriginal: 'One' });
		const rows = [
			{ qid: 'Q1', reason: 'r', sourceUrl: 'https://en.wikipedia.org/wiki/One', mature: true },
			{ qid: 'Q404', reason: 'r', sourceUrl: 'https://en.wikipedia.org/wiki/Gone', mature: false }
		];
		expect(await importCanon(t.db, rows)).toEqual({ imported: 1, missing: ['Q404'] });
		await importCanon(t.db, [{ ...rows[0], reason: 'updated' }]);
		const stored = await t.db.select().from(s.canon);
		expect(stored).toHaveLength(1);
		expect(stored[0]).toMatchObject({ filmId: 'Q1', reason: 'updated', mature: true });
	});
});
