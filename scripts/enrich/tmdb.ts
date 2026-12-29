// Attach TMDB records and artwork references to films that already carry an IMDb id (src/lib/server/enrich/tmdb-run.ts).
// Needs DATABASE_URL and TMDB_READ_TOKEN in .env. The token is for this job only: the web app never reads it.
//   pnpm enrich:tmdb [--limit N]   films this run (default 6000, ceiling 8000). Rerun to resume: done films are skipped.
//   pnpm enrich:tmdb --refresh     the weekly run (default 600 films): what is missing or due, recent and upcoming, then the oldest
//   pnpm enrich:tmdb --related     rebuild the TMDB related edges from what is stored (no TMDB calls)
//   pnpm enrich:tmdb --images      artwork only: English/wordless posters, stills and title logos for films already held
//   pnpm enrich:tmdb --backfill    refetch held films whose record lacks the film-page extras or the collection id (uses the stored TMDB id, no IMDb lookup)
// Refresh: a record older than REFRESH_DAYS is fetched again, so nothing outlives TMDB's 6-month cache limit.
import { isNotNull, sql } from 'drizzle-orm';
import * as s from '../../src/lib/server/db/schema';
import {
	buildTmdbRelated,
	enrichTmdbFilms,
	filmsDue,
	pickArtwork,
	saveTmdbImages,
	type Stats,
	type Target
} from '../../src/lib/server/enrich/tmdb-run';
import { TMDB_MAX_CACHE_DAYS, TmdbAuthError, createTmdb } from '../../src/lib/server/enrich/tmdb';
import { assignTiers } from '../../src/lib/server/enrich/tiers';
import { arg, connect, live, need, peakPerMinute } from '../ingest/lib';
import { syncCollections } from '../../src/lib/server/enrich/collections-run';
import { priority, recordRun } from './lib';

const REFRESH_DAYS = TMDB_MAX_CACHE_DAYS - 30;
const db = connect();

if (process.argv.includes('--related')) {
	console.log(JSON.stringify({ relatedEdges: await buildTmdbRelated(db) }));
	process.exit(0);
}

const token = need('TMDB_READ_TOKEN');
const l = live();
const refresh = process.argv.includes('--refresh');
const fallback = refresh ? 600 : 6000;
const limit = Math.min(Math.max(Number(arg('limit', '')) || fallback, 1), 8000);

if (process.argv.includes('--images')) {
	// Films whose artwork references predate this run's 7-day window; rerun to resume. One request per film.
	const queue = await db
		.select({ id: s.films.id, tmdbId: s.films.tmdbId })
		.from(s.films)
		.innerJoin(s.filmTmdb, sql`${s.filmTmdb.filmId} = ${s.films.id}`)
		.where(
			sql`${isNotNull(s.films.tmdbId)} and ${s.films.tier} <> 'C' and not ${s.filmTmdb.adult}
			and coalesce((${s.films.src}->'tmdbImages'->>'at')::timestamptz, 'epoch') < now() - interval '7 days'`
		)
		.orderBy(sql`${s.filmTmdb.popularity} desc nulls last`)
		.limit(limit);
	const api = createTmdb({ token, fetch: l.fetch, sleep: l.sleep, now: l.now, gapMs: 80 });
	const out = {
		films: queue.length,
		done: 0,
		cards: 0,
		logos: 0,
		missing: 0,
		errors: 0,
		stopped: ''
	};
	const work = async () => {
		for (let f = queue.shift(); f && !out.stopped; f = queue.shift()) {
			try {
				const r = await api.images(f.tmdbId!);
				if (r.kind === 'rate_limited') out.stopped = 'rate_limited';
				else if (r.kind === 'error') out.errors++;
				else {
					const art = pickArtwork(r.kind === 'found' ? r.images : undefined);
					if (r.kind === 'not_found') out.missing++;
					await saveTmdbImages(db, new Date(), f.id, art);
					await db.execute(
						sql`update films set src = src || ${JSON.stringify({ tmdbImages: { source: 'tmdb', at: new Date().toISOString() } })}::jsonb where id = ${f.id}`
					);
					out.done++;
					if (art.card) out.cards++;
					if (art.logo) out.logos++;
				}
			} catch (e) {
				if (e instanceof TmdbAuthError) throw e;
				out.errors++;
			}
			if (out.errors > 100) out.stopped = 'errors';
		}
	};
	await Promise.all(Array.from({ length: 6 }, work));
	await recordRun(db, 'enrich:tmdb-images', out.stopped ? 'failed' : 'succeeded', out);
	console.log(JSON.stringify({ ...out, peakPerMinute: peakPerMinute(l.stats.stamps) }));
	process.exit(0);
}

const backfill = process.argv.includes('--backfill');
const rows = refresh
	? []
	: backfill
		? await db
				.select({ id: s.films.id, imdb: s.films.imdbId, tmdbId: s.films.tmdbId })
				.from(s.films)
				.innerJoin(s.filmTmdb, sql`${s.filmTmdb.filmId} = ${s.films.id}`)
				.where(
					sql`${s.films.kind} = 'film' and ${isNotNull(s.films.imdbId)} and ${s.films.tier} <> 'C' and not coalesce(jsonb_exists(${s.filmTmdb.extras}, 'collectionId'), false)`
				)
		: await db
				.select({ id: s.films.id, imdb: s.films.imdbId, tmdbId: sql<number | null>`null` })
				.from(s.films)
				.where(
					sql`${s.films.kind} = 'film' and ${isNotNull(s.films.imdbId)} and ${s.films.tier} <> 'C'
			and (not exists (select 1 from film_tmdb t where t.film_id = films.id and t.fetched_at > now() - make_interval(days => ${REFRESH_DAYS}))
			and coalesce((${s.films.src}->'tmdbMiss'->>'at')::timestamptz, 'epoch') < now() - interval '30 days')`
				);
const byId = new Map<string, Target>(rows.map((r) => [r.id, r]));
const targets = refresh
	? await filmsDue(db, { now: new Date(), days: REFRESH_DAYS, limit })
	: (
			await priority(
				db,
				rows.map((r) => r.id)
			)
		)
			.slice(0, limit)
			.map((id) => byId.get(id)!);
console.log(`targets: ${targets.length}`);

const tmdb = createTmdb({ token, fetch: l.fetch, sleep: l.sleep, now: l.now, gapMs: 50 });
// Several slices share one paced client: the database round trips overlap, the request rate to TMDB does not rise.
const WORKERS = 12;
const now = () => new Date();
const parts: Stats[] = [];
// In chunks, so a run that is stopped has judged nearly every film it read: a rating can be new.
for (let i = 0; i < targets.length && !parts.some((p) => p.stoppedBy); i += 60) {
	const chunk = targets.slice(i, i + 60);
	parts.push(
		...(await Promise.all(
			Array.from({ length: WORKERS }, (_, w) =>
				enrichTmdbFilms(
					db,
					{ tmdb, now },
					chunk.filter((_, i) => i % WORKERS === w)
				)
			)
		))
	);
	await assignTiers(db, { now, only: chunk.map((t) => t.id), useLead: true });
}
const EMPTY: Stats = {
	processed: 0,
	attached: 0,
	posters: 0,
	backdrops: 0,
	notFound: 0,
	review: 0,
	adult: 0,
	errors: 0,
	stoppedBy: null,
	failures: []
};
const stats = parts.reduce<Stats>(
	(a, b) => ({
		processed: a.processed + b.processed,
		attached: a.attached + b.attached,
		posters: a.posters + b.posters,
		backdrops: a.backdrops + b.backdrops,
		notFound: a.notFound + b.notFound,
		review: a.review + b.review,
		adult: a.adult + b.adult,
		errors: a.errors + b.errors,
		stoppedBy: a.stoppedBy ?? b.stoppedBy,
		failures: [...a.failures, ...b.failures]
	}),
	EMPTY
);
// Adult-flagged records never keep TMDB artwork and are tier C (hidden everywhere), whichever code version stored them.
await db.execute(
	sql`delete from images where provider = 'tmdb' and film_id in (select film_id from film_tmdb where adult)`
);
await db.execute(
	sql`update films set tier = 'C', mature = false where tier <> 'C' and id in (select film_id from film_tmdb where adult)`
);
const relatedEdges = stats.stoppedBy ? null : await buildTmdbRelated(db);
// Films just added or refreshed can name a collection we do not hold yet.
const collections = stats.stoppedBy
	? null
	: await syncCollections(db, { tmdb, now: () => new Date() }, { max: 200, maxImports: 0 });
await recordRun(db, 'enrich:tmdb', stats.stoppedBy ? 'failed' : 'succeeded', {
	...stats,
	relatedEdges,
	collections,
	failures: stats.failures.slice(0, 50)
});
console.log(
	JSON.stringify({
		...stats,
		relatedEdges,
		collections,
		failures: stats.failures.slice(0, 20),
		httpByStatus: l.stats.byStatus,
		requests: l.stats.requests,
		peakPerMinute: peakPerMinute(l.stats.stamps)
	})
);
