// Brings recognisable TV shows into the catalog from TMDB, the way tmdb-discover.ts does films, and stores the ordered lists the
// TV shelves read. Needs DATABASE_URL and TMDB_READ_TOKEN in .env. docs/TV-SERIES.md has the evidence behind the vote floors.
//   pnpm enrich:shows [--max-new N]   new shows this run (default 100, at most 600). Rerun any day: it only adds what is missing,
//                                     and re-reads shows whose record has aged.
//   pnpm enrich:shows --wide          also every show past a lower vote floor, for growing the catalog on purpose (about 100 list
//                                     requests more). Not for the weekly run.
// Plans are evidence queries (a TMDB list, a genre, a country, a type, a vote floor), never title lists. The shows a franchise
// file names are read by their Wikidata id.
import { readdirSync, readFileSync } from 'node:fs';
import { inArray } from 'drizzle-orm';
import { createTmdb } from '../../src/lib/server/enrich/tmdb';
import {
	attach,
	discoverTmdb,
	importOne,
	type Plan
} from '../../src/lib/server/enrich/tmdb-discover';
import { buildTmdbRelated } from '../../src/lib/server/enrich/tmdb-run';
import { showsDue } from '../../src/lib/server/enrich/tmdb-show';
import * as s from '../../src/lib/server/db/schema';
import { arg, connect, live, need, peakPerMinute } from '../ingest/lib';
import { recordRun } from './lib';

const db = connect();
const l = live();
const tmdb = createTmdb({
	token: need('TMDB_READ_TOKEN'),
	fetch: l.fetch,
	sleep: l.sleep,
	now: l.now,
	gapMs: 80
});
const net = { ...tmdb, details: tmdb.show };
const now = () => new Date();
const maxNew = Math.min(Math.max(Number(arg('max-new', '100')) || 100, 1), 600);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const today = now();
const months = (n: number) =>
	iso(new Date(today.getFullYear(), today.getMonth() + n, today.getDate()));

const discover = (
	list: string,
	params: Record<string, string | number>,
	votes: number,
	pages: number
): Plan => ({
	list,
	path: 'discover/tv',
	params: {
		sort_by: 'vote_count.desc',
		include_adult: 'false',
		'vote_count.gte': votes,
		...params
	},
	pages,
	min: { votes }
});

const plans: Plan[] = [
	{ list: 'tv_trending', path: 'trending/tv/week', pages: 3, keep: true, min: { votes: 50 } },
	{
		list: 'tv_upcoming',
		path: 'discover/tv',
		params: {
			sort_by: 'popularity.desc',
			include_adult: 'false',
			'first_air_date.gte': iso(today),
			'first_air_date.lte': months(9)
		},
		pages: 2,
		keep: true,
		min: { popularity: 5 }
	},
	// Philippine television first: its own floor, or none of it would ever qualify.
	discover('tv_philippines', { with_origin_country: 'PH' }, 5, 4),
	discover('tv_known', {}, 2000, 8),
	discover('tv_anime', { with_genres: '16', with_original_language: 'ja' }, 800, 3),
	discover('tv_korean', { with_original_language: 'ko' }, 300, 3),
	discover('tv_mini', { with_type: '2' }, 700, 3),
	discover('tv_top_rated', { sort_by: 'vote_average.desc' }, 1500, 3),
	discover('tv_recent', { 'first_air_date.gte': months(-12), sort_by: 'popularity.desc' }, 150, 2),
	// The same streaming services as candidates.ts, by TMDB network id.
	discover(
		'tv_recent_streaming',
		{
			with_networks: '213|1024|2739|2552|49|3186|6783|453|4330|1330|5972|7237|2980|3547|4597',
			'first_air_date.gte': months(-12),
			sort_by: 'popularity.desc'
		},
		50,
		2
	),
	discover(
		'tv_recent_korean',
		{
			with_original_language: 'ko',
			'first_air_date.gte': months(-12),
			sort_by: 'popularity.desc'
		},
		20,
		2
	),
	// Most wanted first, since a run stops at --max-new.
	...(process.argv.includes('--wide')
		? [
				discover('tv_wide_korean', { with_original_language: 'ko' }, 100, 20),
				discover('tv_wide_filipino', { with_origin_country: 'PH' }, 3, 10),
				discover('tv_wide_anime', { with_genres: '16', with_original_language: 'ja' }, 300, 20),
				discover('tv_wide_known', {}, 500, 80)
			]
		: [])
];

// Shows the franchise files place, first: a timeline with a missing show is worse than one fewer popular title.
const wanted = new Set<string>();
for (const f of readdirSync('data/franchise').filter((x) => x.endsWith('.json')))
	for (const e of (
		JSON.parse(readFileSync(`data/franchise/${f}`, 'utf8')) as {
			entries: { type: string; qid: string | null }[];
		}
	).entries)
		if (e.type === 'tv' && e.qid) wanted.add(e.qid);
const held = new Set(
	(
		await db
			.select({ id: s.films.id })
			.from(s.films)
			.where(inArray(s.films.id, [...wanted]))
	).map((r) => r.id)
);
const franchise = {
	wanted: wanted.size,
	imported: 0,
	notOnTmdb: [] as string[],
	failed: [] as string[]
};
for (const qid of wanted) {
	if (held.has(qid) || franchise.imported >= maxNew) continue;
	const id = await tmdb.showByWikidata(qid);
	if (!id) {
		franchise.notOnTmdb.push(qid);
		continue;
	}
	const r = await importOne(db, { tmdb: net, now }, id);
	if (r.kind === 'ok' && r.filmId === qid) franchise.imported++;
	else franchise.failed.push(`${qid} (tv ${id}): ${r.kind === 'error' ? r.why : r.kind}`);
	if (r.kind === 'rate_limited') break;
}

const stats = await discoverTmdb(db, { tmdb: net, now }, plans, {
	maxNew: Math.max(maxNew - franchise.imported, 0),
	kind: 'show'
});

const aged = await showsDue(db, now(), Number(arg('max-refresh', '200')));
let reread = 0;
if (stats.stoppedBy !== 'rate_limited')
	for (const f of aged) {
		const r = await tmdb.show(f.tv);
		if (r.kind === 'rate_limited') break;
		if (r.kind !== 'found') continue;
		await attach(db, now, { id: f.id, kind: 'show' }, r.movie, r.show);
		reread++;
	}

const relatedEdges = stats.stoppedBy === 'rate_limited' ? null : await buildTmdbRelated(db);
const out = {
	franchise,
	...stats,
	reread,
	relatedEdges,
	failures: stats.failures.slice(0, 50)
};
const failed = stats.stoppedBy === 'rate_limited' || stats.failedLists.length > 0;
await recordRun(db, 'enrich:shows', failed ? 'failed' : 'succeeded', out);
console.log(
	JSON.stringify({
		...out,
		skipped: out.skipped.length,
		requests: l.stats.requests,
		byStatus: l.stats.byStatus,
		peakPerMinute: peakPerMinute(l.stats.stamps)
	})
);
