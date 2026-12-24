// Tier evidence from Wikidata for films already in the database (docs/TIERS.md). Run:
//   node --env-file=.env node_modules/tsx/dist/cli.mjs scripts/ingest/evidence.ts [--batch 80] [--max-queries 25] [--stale-days N]
// Serial, contact User-Agent, 150/min cap from runSparql, hard ceiling of --max-queries SPARQL queries per run.
import { fetchEvidence } from '../../src/lib/server/ingest/evidence';
import { recordRun } from '../enrich/lib';
import { arg, connect, live, peakPerMinute, userAgent } from './lib';

const db = connect();
const l = live();
const t0 = Date.now();
try {
	const r = await fetchEvidence({
		...l,
		userAgent: userAgent(),
		db,
		batchSize: Number(arg('batch', '80')),
		maxQueries: Number(arg('max-queries', '25')),
		staleDays: arg('stale-days') ? Number(arg('stale-days')) : undefined
	});
	const stats = {
		...r,
		requests: l.stats.requests,
		byStatus: l.stats.byStatus,
		peakPerMinute: peakPerMinute(l.stats.stamps),
		seconds: Math.round((Date.now() - t0) / 1000)
	};
	await recordRun(db, 'ingest:evidence', 'succeeded', stats);
	console.log(JSON.stringify(stats));
} catch (e) {
	await recordRun(db, 'ingest:evidence', 'failed', {
		error: String(e),
		requests: l.stats.requests,
		byStatus: l.stats.byStatus
	});
	console.error(String(e));
	process.exitCode = 1;
}
