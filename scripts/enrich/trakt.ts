// Trakt ids + artwork REFERENCES (URLs in Postgres). No image is downloaded or stored: the /art route
// fetches on demand and the CDN caches (docs/ARTWORK.md). Needs DATABASE_URL, TRAKT_CLIENT_ID, UA_CONTACT in .env.
//   pnpm enrich:trakt [--limit N]      (default 300 films per run, at most 1000)
import { and, eq, isNotNull, sql } from 'drizzle-orm';
import * as s from '../../src/lib/server/db/schema';
import { enrichTraktFilms, type Target } from '../../src/lib/server/enrich/trakt-run';
import { createTrakt } from '../../src/lib/server/enrich/trakt';
import { arg, connect, live, need, peakPerMinute } from '../ingest/lib';
import { priority, recordRun } from './lib';

const db = connect();
const key = need('TRAKT_CLIENT_ID');
const l = live();
// Bounded by default: an unbounded loop over a provider is how the Blob cap was exceeded. Raise it on purpose, up to a ceiling.
const RUN_DEFAULT = 300;
const RUN_CEILING = 1000;
const limit = Math.min(
	Math.max(Number(arg('limit', String(RUN_DEFAULT))) || RUN_DEFAULT, 1),
	RUN_CEILING
);

// Films with an IMDb id that still lack a Trakt id or a poster, minus those already queued for review.
const rows = await db
	.select({
		id: s.films.id,
		imdb: s.films.imdbId,
		title: s.films.titleOriginal,
		year: s.films.year,
		traktId: s.films.traktId
	})
	.from(s.films)
	.where(
		and(
			eq(s.films.kind, 'film'),
			isNotNull(s.films.imdbId),
			sql`(${s.films.traktId} is null or not exists (select 1 from images i where i.film_id = films.id and i.kind = 'poster'))`,
			sql`not exists (select 1 from match_review m where m.film_id = films.id and m.candidate->>'provider' = 'trakt')`
		)
	);
const byId = new Map(rows.map((r) => [r.id, r as Target]));
const targets = (
	await priority(
		db,
		rows.map((r) => r.id)
	)
)
	.slice(0, limit)
	.map((id) => byId.get(id)!);
console.log(`targets: ${targets.length} of ${rows.length} eligible`);

const trakt = createTrakt({ key, fetch: l.fetch, sleep: l.sleep, now: l.now });
const stats = await enrichTraktFilms(db, { trakt, now: () => new Date() }, targets, {
	concurrency: 4
});
await recordRun(db, 'enrich:trakt', stats.stoppedBy ? 'failed' : 'succeeded', {
	...stats,
	failures: stats.failures.slice(0, 50)
});
console.log(
	JSON.stringify({
		...stats,
		failures: stats.failures.slice(0, 30),
		httpByStatus: l.stats.byStatus,
		requests: l.stats.requests,
		peakPerMinute: peakPerMinute(l.stats.stamps)
	})
);
