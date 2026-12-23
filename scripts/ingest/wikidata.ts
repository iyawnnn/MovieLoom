// Live Wikidata ingest. Run: pnpm ingest:wikidata -- --mode benchmark|ph [--batch 40] [--max-batches N] [--limit 1500]
// benchmark: the QIDs in data/benchmark-qids.csv (the lab's verified identity set). ph: Philippine films modified
// since the cursor that have an IMDb id or an English Wikipedia article, capped at --limit films.
import { readFileSync } from 'node:fs';
import { desc, eq } from 'drizzle-orm';
import * as s from '../../src/lib/server/db/schema';
import { runIngest } from '../../src/lib/server/ingest/wikidata';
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
	linked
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
