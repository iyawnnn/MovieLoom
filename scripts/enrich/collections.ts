// Movie collections from TMDB (src/lib/server/enrich/collections-run.ts). Needs DATABASE_URL and TMDB_READ_TOKEN in .env.
//   pnpm enrich:collections [--max N] [--max-new N]   new and due collections (default 1000), then missing members (default 300)
//   pnpm enrich:collections --search "name"           also look a collection up by name, for one no held film leads to
// Rerun any day: a collection is fetched again only when it is due (45 days, or 7 while a film in it is new or upcoming).
import { syncCollections } from '../../src/lib/server/enrich/collections-run';
import { createTmdb } from '../../src/lib/server/enrich/tmdb';
import { arg, connect, live, need, peakPerMinute } from '../ingest/lib';
import { recordRun } from './lib';

const db = connect();
const l = live();
const tmdb = createTmdb({
	token: need('TMDB_READ_TOKEN'),
	fetch: l.fetch,
	sleep: l.sleep,
	now: l.now,
	gapMs: 50
});
const num = (name: string, def: number, cap: number) => {
	const n = Number(arg(name, String(def)));
	return Math.min(Math.max(Number.isFinite(n) ? n : def, 0), cap);
};
const query = arg('search')?.trim();
const extra: number[] = [];
if (query) {
	const r = await tmdb.list('search/collection', { query, include_adult: 'false' });
	if (r.kind === 'found')
		extra.push(
			...r.results
				.filter((c) => !c.adult)
				.slice(0, 5)
				.map((c) => c.id)
		);
	console.log(`search: ${extra.length} collections`);
}
const stats = await syncCollections(
	db,
	{ tmdb, now: () => new Date() },
	{ max: query ? 0 : num('max', 1000, 3000), maxImports: num('max-new', 300, 1000), extra }
);
await recordRun(db, 'enrich:collections', stats.stoppedBy ? 'failed' : 'succeeded', {
	...stats,
	failures: stats.failures.slice(0, 50)
});
console.log(
	JSON.stringify({
		...stats,
		failures: stats.failures.slice(0, 20),
		requests: l.stats.requests,
		httpByStatus: l.stats.byStatus,
		peakPerMinute: peakPerMinute(l.stats.stamps)
	})
);
