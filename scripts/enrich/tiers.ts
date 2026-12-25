// CP-06 live run: apply classifyFilm to every film from stored evidence, then check the benchmark.
//   node --env-file=.env node_modules/tsx/dist/cli.mjs scripts/enrich/tiers.ts
import { readFileSync } from 'node:fs';
import { assignTiers } from '../../src/lib/server/enrich/tiers';
import { isAdultCert } from '../../src/lib/server/policy/tier';
import { connect } from '../ingest/lib';
import { recordRun } from './lib';

const db = connect();
const dryRun = process.argv.includes('--dry-run');
const reviewedAdultRatings = new Map<string, string>();
for (const { filmId, rating, sourceUrl } of JSON.parse(
	readFileSync('data/adult-ratings.json', 'utf8')
) as Array<{ filmId: string; rating: string; sourceUrl: string }>) {
	if (!/^Q\d+$/.test(filmId) || !isAdultCert(rating) || new URL(sourceUrl).protocol !== 'https:')
		throw new Error(`Invalid reviewed adult rating for ${filmId}`);
	reviewedAdultRatings.set(filmId, `${rating}: ${sourceUrl}`);
}
const useLead = process.argv.includes('--lead');
const r = await assignTiers(db, { now: () => new Date(), dryRun, reviewedAdultRatings, useLead });
const brief = {
	...r,
	aToC: r.aToC.slice(0, 50),
	aToB: r.aToB.slice(0, 50),
	bToA: r.bToA.length,
	bToASample: r.bToA.slice(0, 5),
	heldC: r.heldC.slice(0, 50)
};
if (!dryRun) await recordRun(db, 'enrich:tiers', 'succeeded', brief);
console.log(JSON.stringify({ dryRun, useLead, ...brief }));
if (r.aToB.length)
	console.log(`NOTE: ${r.aToB.length} film(s) moved from A to B (conflicting rating or evidence)`);
if (r.heldC.length)
	console.log(
		`ALERT: ${r.heldC.length} tier C film(s) would now qualify and were held in C for review`
	);
if (r.aToC.length) console.log(`ALERT (FR-D5): ${r.aToC.length} film(s) moved from A to C`);
