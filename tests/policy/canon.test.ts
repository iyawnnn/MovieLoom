import { afterEach, describe, expect, it } from 'vitest';
import { testDb } from '../helpers/db';
import * as s from '../../src/lib/server/db/schema';
import { importCanon, parseCanonCsv } from '../../src/lib/server/policy/canon';

const HEAD = 'qid,reason,source_url,mature\n';

describe('parseCanonCsv', () => {
	it('accepts a source-backed row and reads the mature flag', () => {
		const r = parseCanonCsv(
			`${HEAD}Q1,Listed classic,https://en.wikipedia.org/wiki/X,false\nQ2,"Award, listed",https://www.wikidata.org/wiki/Q2,true\nQ3,MTRCB rated PG as reported by Philstar,https://www.philstar.com/pang-masa/x,false\n`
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
			},
			{
				qid: 'Q3',
				reason: 'MTRCB rated PG as reported by Philstar',
				sourceUrl: 'https://www.philstar.com/pang-masa/x',
				mature: false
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
					'Q7,ok,https://www.philstar.com/x,false', // Philstar is rating evidence only
					'X8,ok,https://en.wikipedia.org/wiki/X,false', // not a QID
					'Q9,,https://en.wikipedia.org/wiki/X,false', // no reason
					'Q10,ok,https://en.wikipedia.org/wiki/X,maybe' // bad flag
				].join('\n')
		);
		expect(r.rows).toEqual([]);
		expect(r.rejected.map((x) => x.line)).toEqual([2, 3, 4, 5, 6, 7, 8, 9]);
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
