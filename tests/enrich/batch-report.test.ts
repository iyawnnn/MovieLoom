import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { eq } from 'drizzle-orm';
import { afterAll, expect, it } from 'vitest';
import * as s from '../../src/lib/server/db/schema';
import {
	buildReport,
	databaseBytes,
	snapshot,
	type Meter
} from '../../src/lib/server/enrich/batch-report';
import { testDb } from '../helpers/db';

const { db, close } = await testDb();
afterAll(close);

it('separates new titles from updates, tracks franchises and lists what was left out', async () => {
	await db.insert(s.films).values([
		{ id: 'Q1', titleOriginal: 'Held', year: 2001, tmdbId: 1 },
		{ id: 'Q2', titleOriginal: 'Untouched', year: 2002 }
	]);
	await db.insert(s.filmTmdb).values({ filmId: 'Q1', tmdbId: 1, voteCount: 10, voteAverage: 6 });
	await db.insert(s.franchises).values({ slug: 'saga', name: 'Saga', kind: 'f', description: 'd' });
	const entry = { franchiseSlug: 'saga', confidence: 'official' };
	await db.insert(s.franchiseEntries).values([
		{ ...entry, position: 1, title: 'Held', type: 'film', filmId: 'Q1' },
		{ ...entry, position: 2, title: 'Second', type: 'film' },
		{ ...entry, position: 3, title: 'A Short', type: 'short' }
	]);
	const before = await snapshot(db, '2026-12-29');

	await db.insert(s.films).values({
		id: 'T3',
		titleOriginal: '=Second',
		year: 2026,
		tmdbId: 3,
		countries: ['Philippines'],
		languages: ['Tagalog'],
		genres: ['drama film']
	});
	await db
		.insert(s.filmTmdb)
		.values({ filmId: 'T3', tmdbId: 3, originalLanguage: 'tl', voteCount: 4, voteAverage: 9 });
	await db
		.update(s.franchiseEntries)
		.set({ filmId: 'T3' })
		.where(eq(s.franchiseEntries.position, 2));
	await db.update(s.filmTmdb).set({ voteCount: 900 }).where(eq(s.filmTmdb.filmId, 'Q1'));
	await db.insert(s.usage).values({ scope: 'neurons', day: '2026-12-29', aiNeurons: 12_300 });
	const after = await snapshot(db, '2026-12-29');

	const { csv, markdown } = buildReport(before, after, {
		jobs: [{ spec: 'enrich:discover', code: 0 }],
		runs: [
			{
				job: 'enrich:discover',
				status: 'succeeded',
				stats: {
					skipped: [
						{ list: 'popular', tmdbId: 8, title: 'Too, "Small"', reason: 'below the floor' },
						{ list: 'trending', tmdbId: 8, title: 'Too, "Small"', reason: 'below the floor' },
						// Imported after all, by a later list with a lower floor.
						{ list: 'popular', tmdbId: 3, title: '=Second', reason: 'below the floor' }
					],
					failures: ['77: HTTP 500']
				}
			}
		],
		meters: [{ 'api.themoviedb.org': { requests: 5, failed: 1, sent: 0, received: 2048 } }]
	});

	const rows = csv.split('\r\n');
	const titles = rows.filter((r) => r.startsWith('title,'));
	expect(titles).toHaveLength(2);
	// A formula is defused, and a rating under 5 votes is not shown.
	expect(titles[0]).toBe("title,new,'=Second,film,2026,Filipino,Philippines,drama film,,4,,T3,,,");
	expect(titles[1]).toContain('title,updated,Held,film,2001,');
	expect(titles[1]).toContain(',rating,');
	expect(rows).toContain('franchise,completed,Saga,franchise,,,,,,,,saga,,1/2,2/2');
	expect(csv).toContain('A Short');
	expect(rows.filter((r) => r.includes('"Too, ""Small"""'))).toHaveLength(1);
	expect(csv).not.toContain('popular,below');
	expect(rows.filter((r) => r.startsWith('skipped,') && r.includes('=Second'))).toHaveLength(0);
	expect(csv).toContain('HTTP 500');
	expect(rows).toContain('count,,films,,,,,,,,,,,2,3');
	expect(markdown).toContain('New titles: 1');
	expect(markdown).toContain('Updated records: 1');
	expect(markdown).toContain('| Filipino | 1 |');
	expect(markdown).toContain('AI neurons: 123');
	expect(markdown).toContain('api.themoviedb.org');
});

it('counts a job’s requests and bytes by host, without URLs', async () => {
	const server = createServer((_q, res) => res.end('x'.repeat(1000)));
	await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
	const { port } = server.address() as { port: number };
	const out = join(mkdtempSync(join(tmpdir(), 'meter-')), 'meter.json');
	try {
		await promisify(execFile)(
			process.execPath,
			[
				'--import',
				pathToFileURL(resolve('scripts/enrich/meter.mjs')).href,
				'-e',
				`fetch('http://127.0.0.1:${port}/a?key=hidden', { method: 'POST', body: 'abc' }).then((r) => r.text())`
			],
			{ env: { ...process.env, BATCH_METER: out } }
		);
	} finally {
		server.close();
	}
	const text = readFileSync(out, 'utf8');
	expect(JSON.parse(text)).toEqual({
		'127.0.0.1': { requests: 1, failed: 0, sent: 3, received: 1000 }
	});
	expect(text).not.toContain('hidden');
});

it('adds up what was read from the database, and reports notes and totals', async () => {
	const h = (received: number) => ({ requests: 1, failed: 0, sent: 0, received });
	const meters: Meter[] = [
		{ 'ep-a.neon.tech': h(100), 'api.themoviedb.org': h(9999) },
		{ 'ep-a.neon.tech': h(50) }
	];
	expect(databaseBytes(meters)).toBe(150);
	const snap = await snapshot(db, '2026-12-29');
	const runs = [
		{
			job: 'enrich:discover',
			status: 'failed',
			stats: {
				failures: ['trending p1: HTTP 503'],
				skipped: [{ tmdbId: 50, title: 'X', reason: 'weak' }]
			}
		}
	];
	const r = buildReport(snap, snap, { jobs: [], runs, meters, notes: ['Not run: time.'] });
	expect(r.counts).toEqual({ added: 0, updated: 0, removed: 0, skipped: 1, failed: 1 });
	expect(r.markdown).toContain('- Not run: time.');
});
