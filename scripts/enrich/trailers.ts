// Validate trailer pointers and search within the YouTube ledger (search <= 30/day, units <= 3,000/day).
//   pnpm enrich:trailers [--limit N] [--max-searches N] [--kind show] [--older-than days]
// --older-than rechecks sooner than the usual 25 days (0 = everything).
// Shows bring their own trailer ids from TMDB, so a run for them needs no searches (--max-searches 0).
import { readFileSync } from 'node:fs';
import { eq } from 'drizzle-orm';
import * as s from '../../src/lib/server/db/schema';
import { importChannels, parseChannelsCsv } from '../../src/lib/server/enrich/channels';
import { createYtLedger, pacificDay } from '../../src/lib/server/enrich/ledger';
import { trailersDue, validateTrailers } from '../../src/lib/server/enrich/trailers-run';
import { createYouTube } from '../../src/lib/server/enrich/youtube';
import { arg, connect, live, need } from '../ingest/lib';
import { priority, recordRun } from './lib';

const db = connect();
const l = live();
const { rows, rejected } = parseChannelsCsv(readFileSync('data/channels.csv', 'utf8'));
await importChannels(db, rows);
const yt = createYouTube({
	key: need('YOUTUBE_API_KEY'),
	fetch: l.fetch,
	ledger: createYtLedger(db, () => new Date())
});
const kind = arg('kind') === 'show' ? 'show' : 'film';
const maxSearches = Number(arg('max-searches', '30'));
const older = arg('older-than');
const freshDays = older === undefined ? undefined : Number(older);
const due = await trailersDue(db, { kind, searches: maxSearches, now: new Date(), freshDays });
const ids = (await priority(db, due)).slice(0, Number(arg('limit', '0')) || Infinity);
const stats = await validateTrailers(db, yt, {
	ids,
	now: () => new Date(),
	maxSearches,
	freshDays
});
const day = (await db.select().from(s.usage).where(eq(s.usage.scope, 'youtube'))).find(
	(x) => x.day === pacificDay(new Date())
);
await recordRun(db, 'enrich:trailers', stats.stoppedBy ? 'failed' : 'succeeded', {
	...stats,
	failures: stats.failures.slice(0, 50)
});
console.log(
	JSON.stringify({
		channelsImported: rows.length,
		channelsRejected: rejected,
		candidates: ids.length,
		...stats,
		httpByStatus: l.stats.byStatus,
		requests: l.stats.requests,
		ledgerToday: { day: day?.day, ytUnits: day?.ytUnits ?? 0, ytSearches: day?.ytSearches ?? 0 }
	})
);
