// CP-06 live run: apply classifyFilm to every film from stored evidence, then check the benchmark.
//   node --env-file=.env node_modules/tsx/dist/cli.mjs scripts/enrich/tiers.ts
import { assignTiers } from '../../src/lib/server/enrich/tiers';
import { connect } from '../ingest/lib';
import { recordRun } from './lib';

const db = connect();
const r = await assignTiers(db, { now: () => new Date() });
await recordRun(db, 'enrich:tiers', 'succeeded', { ...r, aToC: r.aToC.slice(0, 50) });
console.log(JSON.stringify(r));
if (r.aToC.length) console.log(`ALERT (FR-D5): ${r.aToC.length} film(s) moved from A to C`);
