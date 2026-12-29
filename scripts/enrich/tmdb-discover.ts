// Brings recognisable films into the catalog from TMDB (src/lib/server/enrich/tmdb-discover.ts) and stores the ordered
// lists the home shelves read (trending, now playing, upcoming, popular). Needs DATABASE_URL and TMDB_READ_TOKEN in .env.
//   pnpm enrich:discover [--max-new N]   new films this run (default 400). Rerun any day: it only adds what is missing.
//   pnpm enrich:discover --wide          also every film past a vote floor, for growing the catalog on purpose (about 330 list
//                                        requests more). Not for the weekly run. Follow it with enrich:collections.
// Categories are evidence queries (a TMDB list, a keyword NAME, genres, a date range, a vote floor), never title lists.
import { discoverTmdb, type Plan } from '../../src/lib/server/enrich/tmdb-discover';
import { buildTmdbRelated } from '../../src/lib/server/enrich/tmdb-run';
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
	gapMs: 150
});
const maxNew = Math.min(Math.max(Number(arg('max-new', '400')) || 400, 1), 1500);

const today = new Date();
const iso = (d: Date) => d.toISOString().slice(0, 10);
const yearsAgo = (n: number) =>
	iso(new Date(today.getFullYear() - n, today.getMonth(), today.getDate()));

/** `a|b` = any of these keywords. Names are resolved to TMDB ids at run time. */
async function kw(names: string[]): Promise<string> {
	const ids = (await Promise.all(names.map((n) => tmdb.keywordIds(n)))).flat();
	return [...new Set(ids)].join('|');
}
const discover = (
	list: string,
	params: Record<string, string | number>,
	votes: number,
	pages: number
): Plan => ({
	list,
	path: 'discover/movie',
	params: {
		sort_by: 'vote_count.desc',
		include_adult: 'false',
		'vote_count.gte': votes,
		...params
	},
	pages,
	min: { votes }
});

const twist = await kw(['plot twist', 'twist ending', 'plot twists', 'surprise ending']);
const psych = await kw(['psychological thriller']);
const timeTravel = await kw(['time travel', 'time loop']);
const feelGood = await kw(['feel good', 'feel-good', 'heartwarming']);

const plans: Plan[] = [
	{
		list: 'trending',
		path: 'trending/movie/week',
		pages: 3,
		keep: true,
		min: { votes: 100, popularity: 30 }
	},
	{
		list: 'now_playing',
		path: 'movie/now_playing',
		pages: 3,
		keep: true,
		min: { votes: 50, popularity: 20 }
	},
	// TMDB's own "upcoming" list is only about a month long; a release-date window ranks the wider slate by popularity.
	{
		list: 'upcoming',
		path: 'discover/movie',
		params: {
			sort_by: 'popularity.desc',
			include_adult: 'false',
			with_release_type: '2|3',
			'primary_release_date.gte': iso(today),
			'primary_release_date.lte': iso(
				new Date(today.getFullYear(), today.getMonth() + 9, today.getDate())
			)
		},
		pages: 4,
		keep: true,
		min: { popularity: 5 }
	},
	{ list: 'popular', path: 'movie/popular', pages: 3, keep: true, min: { votes: 300 } },
	// Released to a streaming service, so never in cinemas' lists. The same services as candidates.ts, by TMDB company id.
	discover(
		'recent_streaming',
		{
			with_companies: '178464|145174|185004|198834|20580|210099|7429|158691|194232|148042',
			'primary_release_date.gte': yearsAgo(1),
			sort_by: 'popularity.desc'
		},
		100,
		2
	),
	// Recognisable films for the evidence categories (what the shelves and the assistant filter on later).
	discover('top_rated', { sort_by: 'vote_average.desc' }, 8000, 5),
	...(twist ? [discover('twist', { with_keywords: twist }, 2000, 3)] : []),
	...(psych ? [discover('psychological', { with_keywords: psych }, 1500, 3)] : []),
	...(timeTravel ? [discover('time_travel', { with_keywords: timeTravel }, 2000, 3)] : []),
	...(feelGood ? [discover('feel_good', { with_keywords: feelGood }, 800, 2)] : []),
	discover(
		'romcom_2000s',
		{
			with_genres: '35,10749',
			'primary_release_date.gte': '2000-01-01',
			'primary_release_date.lte': '2009-12-31'
		},
		1500,
		3
	),
	discover(
		'romcom_recent',
		{
			with_genres: '35,10749',
			'primary_release_date.gte': yearsAgo(3),
			sort_by: 'popularity.desc'
		},
		150,
		2
	),
	discover('horror', { with_genres: '27' }, 2000, 4),
	discover(
		'recent_hits',
		{ 'primary_release_date.gte': yearsAgo(1), sort_by: 'popularity.desc' },
		500,
		3
	),
	// Most wanted first, since a run stops at --max-new. A smaller audience is enough where TMDB has few voters.
	...(process.argv.includes('--wide')
		? [
				discover('wide_animation', { with_genres: '16' }, 1000, 30),
				discover('wide_korean', { with_original_language: 'ko' }, 200, 15),
				discover('wide_filipino', { with_original_language: 'tl' }, 10, 20),
				discover('wide_japanese', { with_original_language: 'ja' }, 500, 15),
				discover('wide_known', {}, 1000, 300)
			]
		: [])
];

const stats = await discoverTmdb(db, { tmdb, now: () => new Date() }, plans, { maxNew });
const relatedEdges = stats.stoppedBy === 'rate_limited' ? null : await buildTmdbRelated(db);
// The films just imported can name a collection we do not hold yet.
const collections =
	stats.stoppedBy === 'rate_limited'
		? null
		: await syncCollections(db, { tmdb, now: () => new Date() }, { max: 200, maxImports: 0 });
await recordRun(
	db,
	'enrich:discover',
	stats.stoppedBy === 'rate_limited' || stats.failedLists.length ? 'failed' : 'succeeded',
	{
		...stats,
		relatedEdges,
		collections,
		failures: stats.failures.slice(0, 50)
	}
);
console.log(
	JSON.stringify({
		...stats,
		skipped: stats.skipped.length,
		relatedEdges,
		collections,
		failures: stats.failures.slice(0, 20),
		requests: l.stats.requests,
		peakPerMinute: peakPerMinute(l.stats.stamps)
	})
);
