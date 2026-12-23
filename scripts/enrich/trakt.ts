// CP-04 live run: Trakt ids + artwork -> Vercel Blob. Needs DATABASE_URL, TRAKT_CLIENT_ID, UA_CONTACT in .env plus
// BLOB_STORE_ID and VERCEL_OIDC_TOKEN (OIDC only, no static token; see PROGRESS.md CP-04/05/06 for how to get them).
//   node --env-file=.env --env-file=<oidc env file> node_modules/tsx/dist/cli.mjs scripts/enrich/trakt.ts [--limit N]
import { put } from '@vercel/blob';
import { and, isNotNull, sql } from 'drizzle-orm';
import * as s from '../../src/lib/server/db/schema';
import { enrichTraktFilms, type Target } from '../../src/lib/server/enrich/trakt-run';
import { createTrakt } from '../../src/lib/server/enrich/trakt';
import { arg, connect, live, need, peakPerMinute } from '../ingest/lib';
import { priority, recordRun } from './lib';

const db = connect();
const key = need('TRAKT_CLIENT_ID');
need('BLOB_STORE_ID');
need('VERCEL_OIDC_TOKEN');
const l = live();
const limit = Number(arg('limit', '0')) || Infinity;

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

let publicOrigin = '';
const trakt = createTrakt({ key, fetch: l.fetch, sleep: l.sleep, now: l.now });
const stats = await enrichTraktFilms(
	db,
	{
		trakt,
		fetch: l.fetch,
		now: () => new Date(),
		upload: async (k, bytes, type) => {
			const r = await put(k, Buffer.from(bytes), {
				access: 'public',
				contentType: type,
				allowOverwrite: true,
				addRandomSuffix: false
			});
			publicOrigin ||= new URL(r.url).origin;
		}
	},
	targets,
	{ concurrency: 4 }
);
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
		peakPerMinute: peakPerMinute(l.stats.stamps),
		BLOB_PUBLIC_URL: publicOrigin
	})
);
