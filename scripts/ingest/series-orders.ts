// Imports complete, cited franchise orders. Run only after Wikidata ingest: pnpm ingest:series-orders
import { readFileSync } from 'node:fs';
import { importSeriesOrders, parseSeriesOrdersCsv } from '../../src/lib/server/series/orders';
import { connect } from './lib';

const { rows, rejected } = parseSeriesOrdersCsv(readFileSync('data/series-orders.csv', 'utf8'));
if (rejected.length) throw new Error(JSON.stringify({ rejected }));
const result = await importSeriesOrders(connect(), rows);
console.log(JSON.stringify({ parsed: rows.length, ...result }));
if (result.skipped.length) process.exitCode = 1;
