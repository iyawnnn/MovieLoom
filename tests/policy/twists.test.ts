import { afterAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { eq, sql } from 'drizzle-orm';
import { testDb } from '../helpers/db';
import * as s from '../../src/lib/server/db/schema';
import { CONCEPTS } from '../../src/lib/server/discover/concepts';
import { importTwists, parseTwistsCsv } from '../../src/lib/server/policy/twists';

const { db, close } = await testDb();
afterAll(close);

const url = 'https://en.wikipedia.org/w/index.php?title=X&oldid=1';
const csv = (...rows: string[]) => ['qid,title,year,source_url', ...rows].join('\n');
const listed = () =>
	db
		.select({ id: s.discoverList.filmId })
		.from(s.discoverList)
		.where(eq(s.discoverList.list, 'plot_twist'));

describe('parseTwistsCsv', () => {
	it('accepts only an id with a fixed Wikipedia revision', () => {
		const r = parseTwistsCsv(
			csv(
				`Q1,"A, B",2000,${url}`,
				'Q2,No revision,2000,https://en.wikipedia.org/wiki/X',
				`Q3,Elsewhere,2000,https://example.test/?oldid=1`,
				`nope,Bad id,2000,${url}`
			)
		);
		expect(r.rows).toEqual([{ id: 'Q1', sourceUrl: url }]);
		expect(r.rejected.map((x) => x.line)).toEqual([3, 4, 5]);
	});

	it('reads every row of the reviewed file', () => {
		const r = parseTwistsCsv(readFileSync('data/twists.csv', 'utf8'));
		expect(r.rejected).toEqual([]);
		expect(new Set(r.rows.map((x) => x.id)).size).toBe(r.rows.length);
	});
});

describe('importTwists', () => {
	it('lists the held films, follows the file, and counts as evidence of a twist', async () => {
		await db.insert(s.films).values([
			{ id: 'Q1', titleOriginal: 'One' },
			{ id: 'Q2', titleOriginal: 'Two' }
		]);
		const row = (id: string) => ({ id, sourceUrl: url });
		expect(await importTwists(db, [row('Q1'), row('Q2'), row('Q9')])).toEqual({ listed: 2 });
		expect(await importTwists(db, [row('Q2')])).toEqual({ listed: 1 });
		expect(await listed()).toEqual([{ id: 'Q2' }]);
		const found = await db
			.select({ id: s.films.id })
			.from(s.films)
			.where(sql`${CONCEPTS.plot_twist.has()}`);
		expect(found).toEqual([{ id: 'Q2' }]);
	});
});
