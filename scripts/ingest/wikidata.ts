// Live Wikidata ingest. Run: pnpm ingest:wikidata -- --mode benchmark|ph|intl|refresh [--batch 40] [--max-batches N] [--limit 1500] [--min-links 40]
// intl: films covered by at least --min-links Wikipedia editions (a measured notability bar, no title list).
// refresh: every film already in the catalog, to backfill fields added to the query later (e.g. sitelinks).
// benchmark: the QIDs in data/benchmark-qids.csv (the lab's verified identity set). ph: Philippine films modified
// since the cursor that have an IMDb id or an English Wikipedia article, capped at --limit films.
import { readFileSync } from 'node:fs';
import { desc, eq, sql } from 'drizzle-orm';
import * as s from '../../src/lib/server/db/schema';
import { runIngest } from '../../src/lib/server/ingest/wikidata';
import { notableFilmIds } from '../../src/lib/server/ingest/notable';
import { arg, connect, live, peakPerMinute, userAgent } from './lib';

const mode = arg('mode', 'benchmark');
const batchSize = Number(arg('batch', mode === 'ph' ? '50' : '40'));
const db = connect();
const l = live();
const t0 = Date.now();

let job: string;
let ids: string[] | undefined;
let linked = false;
let maxBatches = arg('max-batches') ? Number(arg('max-batches')) : undefined;
if (mode === 'benchmark') {
	job = 'wikidata-benchmark';
	const rows = readFileSync('data/benchmark-qids.csv', 'utf8').trim().split(/\r?\n/).slice(1);
	ids = [...new Set(rows.map((r) => r.split(',')[2]).filter(Boolean))];
} else if (mode === 'intl') {
	job = 'wikidata-intl';
	ids = await notableFilmIds(Number(arg('min-links', '40')), { ...l, userAgent: userAgent() });
	console.log(JSON.stringify({ notableFilms: ids.length }));
} else if (mode === 'refresh') {
	job = 'wikidata-refresh';
	// Only films that do not have the field yet: a rerun after an interruption does not repeat finished work.
	ids = (
		await db
			.select({ id: s.films.id })
			.from(s.films)
			.where(sql`not (${s.films.src} ? 'sitelinks')`)
			.orderBy(s.films.id)
	)
		.map((r) => r.id)
		.filter((id) => /^Q\d+$/.test(id));
} else if (mode === 'ph') {
	job = 'wikidata-ph';
	linked = true;
	if (maxBatches === undefined) {
		// Cap the whole job at --limit films, counting batches already done by an earlier, interrupted run.
		const [last] = await db
			.select()
			.from(s.jobRuns)
			.where(eq(s.jobRuns.job, job))
			.orderBy(desc(s.jobRuns.id))
			.limit(1);
		const done =
			last && last.status !== 'succeeded'
				? ((last.stats as { batches?: number })?.batches ?? 0)
				: 0;
		maxBatches = Math.max(1, Math.ceil(Number(arg('limit', '1500')) / batchSize) - done);
	}
} else throw new Error(`unknown --mode ${mode}`);

const r = await runIngest({
	...l,
	userAgent: userAgent(),
	db,
	job,
	batchSize,
	maxBatches,
	ids,
	linked,
	skipAdultGenres: mode === 'intl'
});
console.log(
	JSON.stringify({
		mode,
		...r,
		requests: l.stats.requests,
		byStatus: l.stats.byStatus,
		peakPerMinute: peakPerMinute(l.stats.stamps),
		seconds: Math.round((Date.now() - t0) / 1000)
	})
);
