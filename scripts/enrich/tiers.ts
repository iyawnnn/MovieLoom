// CP-06 live run: apply classifyFilm to every film from stored evidence, then check the benchmark.
//   node --env-file=.env node_modules/tsx/dist/cli.mjs scripts/enrich/tiers.ts
import { assignTiers } from '../../src/lib/server/enrich/tiers';
import { connect } from '../ingest/lib';
import { recordRun } from './lib';

const db = connect();
const dryRun = process.argv.includes('--dry-run');
const r = await assignTiers(db, { now: () => new Date(), dryRun });
const brief = {
	...r,
	aToC: r.aToC.slice(0, 50),
	aToB: r.aToB.slice(0, 50),
	bToA: r.bToA.length,
	heldC: r.heldC.slice(0, 50)
};
if (!dryRun) await recordRun(db, 'enrich:tiers', 'succeeded', brief);
console.log(JSON.stringify({ dryRun, ...brief }));
if (r.aToB.length)
	console.log(`NOTE: ${r.aToB.length} film(s) moved from A to B (conflicting rating or evidence)`);
if (r.heldC.length)
	console.log(
		`ALERT: ${r.heldC.length} tier C film(s) would now qualify and were held in C for review`
	);
if (r.aToC.length) console.log(`ALERT (FR-D5): ${r.aToC.length} film(s) moved from A to C`);
