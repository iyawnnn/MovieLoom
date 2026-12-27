// Build related-film edges from stored facts. pnpm enrich:related
import { refreshRelated } from '../../src/lib/server/reco/related-run';
import { connect } from '../ingest/lib';
import { recordRun } from './lib';

const db = connect();
const r = await refreshRelated(db);
await recordRun(db, 'enrich:related', 'succeeded', r);
console.log(JSON.stringify(r));
