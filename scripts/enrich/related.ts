// CP-09: build related-film edges from stored facts. node --env-file=.env node_modules/tsx/dist/cli.mjs scripts/enrich/related.ts
import { refreshRelated } from '../../src/lib/server/reco/related-run';
import { connect } from '../ingest/lib';
import { recordRun } from './lib';

const db = connect();
const r = await refreshRelated(db);
await recordRun(db, 'enrich:related', 'succeeded', r);
console.log(JSON.stringify(r));
