// Imports data/canon.csv into the canon table. Rows without a verifiable source are rejected, never imported.
// Run: pnpm ingest:canon  (after the films are ingested; rows for unknown films are listed and skipped)
import { readFileSync } from 'node:fs';
import { importCanon, parseCanonCsv } from '../../src/lib/server/policy/canon';
import { connect } from './lib';

const { rows, rejected } = parseCanonCsv(readFileSync('data/canon.csv', 'utf8'));
const r = await importCanon(connect(), rows);
console.log(
	JSON.stringify({
		parsed: rows.length,
		rejected,
		...r,
		mature: rows.filter((x) => x.mature).length
	})
);
