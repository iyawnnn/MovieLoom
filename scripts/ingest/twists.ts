// Loads data/twists.csv into the plot-twist list. Run: pnpm ingest:twists  (films not held yet are skipped)
import { readFileSync } from 'node:fs';
import { importTwists, parseTwistsCsv } from '../../src/lib/server/policy/twists';
import { connect } from './lib';

const { rows, rejected } = parseTwistsCsv(readFileSync('data/twists.csv', 'utf8'));
const r = await importTwists(connect(), rows);
console.log(JSON.stringify({ parsed: rows.length, rejected, ...r }));
if (rejected.length) process.exitCode = 1;
