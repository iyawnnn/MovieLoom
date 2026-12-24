// Deletes per-client and per-minute usage rows older than 14 days (daily totals stay). Safe to run any time.
//   pnpm maintain:prune
import { pruneUsage } from '../../src/lib/server/usage-prune';
import { connect } from '../ingest/lib';
import { recordRun } from './lib';

const db = connect();
const deleted = await pruneUsage(db, new Date());
await recordRun(db, 'maintain:prune', 'succeeded', { deleted });
console.log(JSON.stringify({ deleted }));
