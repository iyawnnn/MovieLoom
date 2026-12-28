// Joins people known by a TMDB id to their Wikidata id, so one actor's films and shows are found together. Run:
//   pnpm ingest:people      only people not asked about yet; about one Wikidata query per 400
import { linkPeople } from '../../src/lib/server/ingest/people';
import { recordRun } from '../enrich/lib';
import { connect, live, userAgent } from './lib';

const db = connect();
const l = live();
const stats = {
	...(await linkPeople(db, { ...l, userAgent: userAgent() })),
	byStatus: l.stats.byStatus
};
await recordRun(db, 'ingest:people', 'succeeded', stats);
console.log(JSON.stringify(stats));
