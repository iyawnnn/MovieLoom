// Plans a catalog expansion for the owner to approve, then imports exactly what was approved. Needs DATABASE_URL and
// TMDB_READ_TOKEN in .env.
//   pnpm enrich:candidates [--total 300] [--search "name"]   reads only; writes reports/catalog/plan-<start>/. --search puts one
//                                                            film collection first, for a franchise no held film leads to
//   pnpm enrich:candidates --import <candidates.csv>         imports those rows. Run it through catalog:batch, for its report
// Lists are evidence queries (a network, a studio, a language, a genre, a vote floor), never title lists.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import {
	candidateReport,
	pickCandidates,
	readCandidates,
	type Source
} from '../../src/lib/server/enrich/candidates';
import { IMPORT_VOTES, syncCollections } from '../../src/lib/server/enrich/collections-run';
import { createTmdb, type TmdbListItem } from '../../src/lib/server/enrich/tmdb';
import { importOne } from '../../src/lib/server/enrich/tmdb-discover';
import { buildTmdbRelated } from '../../src/lib/server/enrich/tmdb-run';
import type { MediaKind } from '../../src/lib/types';
import { arg, connect, live, need } from '../ingest/lib';
import { recordRun } from './lib';

const db = connect();
const l = live();
const tmdb = createTmdb({
	token: need('TMDB_READ_TOKEN'),
	fetch: l.fetch,
	sleep: l.sleep,
	now: l.now,
	gapMs: 60
});
const now = () => new Date();
const details = (kind: MediaKind, id: number) =>
	kind === 'show' ? tmdb.show(id) : tmdb.details(id);

if (process.argv.includes('--import')) await run(arg('import') ?? '');
else await plan();

async function run(file: string) {
	const rows = readCandidates(readFileSync(file, 'utf8'));
	const st = {
		approved: rows.length,
		imported: 0,
		attached: 0,
		adult: 0,
		stoppedBy: null as 'rate_limited' | null,
		failures: [] as string[]
	};
	for (const { kind, tmdbId } of rows) {
		try {
			const r = await importOne(db, { tmdb: { details: (id) => details(kind, id) }, now }, tmdbId);
			if (r.kind === 'rate_limited') {
				st.stoppedBy = 'rate_limited';
				break;
			}
			if (r.kind === 'error') st.failures.push(`${kind} ${tmdbId}: ${r.why}`);
			else if (r.kind === 'adult') st.adult++;
			else if (r.created) st.imported++;
			else st.attached++;
		} catch (e) {
			st.failures.push(`${kind} ${tmdbId}: ${(e as Error).name}`);
		}
	}
	const ok = !st.stoppedBy;
	const relatedEdges = ok ? await buildTmdbRelated(db) : null;
	// The collections of the new films are recorded; their other members are not imported, since nobody approved those.
	const collections = ok
		? await syncCollections(db, { tmdb, now }, { max: 200, maxImports: 0 })
		: null;
	const out = { ...st, relatedEdges, collections, failures: st.failures.slice(0, 50) };
	await recordRun(db, 'enrich:candidates', ok ? 'succeeded' : 'failed', out);
	console.log(JSON.stringify({ ...out, requests: l.stats.requests }));
	if (!ok) process.exitCode = 1;
}

async function plan() {
	const total = Math.min(Math.max(Number(arg('total', '300')) || 300, 1), 1000);
	const pages = (path: string, params: Record<string, string | number>) => {
		// The next pages are asked for ahead of time: a general list goes through many we already hold.
		const ahead = new Map<number, Promise<TmdbListItem[] | null>>();
		const read = async (n: number): Promise<TmdbListItem[] | null> => {
			const r = await tmdb.list(path, params, n);
			if (r.kind !== 'found') throw new Error(`${path} p${n}: ${r.kind}`);
			return n > r.totalPages ? null : r.results;
		};
		return (n: number) => {
			for (let k = n; k < n + (n > 1 ? 6 : 1); k++) {
				if (ahead.has(k)) continue;
				const p = read(k);
				p.catch(() => {}); // reported when that page is used
				ahead.set(k, p);
			}
			return ahead.get(n)!;
		};
	};
	const discover = (
		kind: MediaKind,
		list: string,
		share: number,
		votes: number,
		params: Record<string, string | number>,
		rest = false
	): Source => ({
		list,
		kind,
		share,
		votes,
		rest,
		page: pages(kind === 'show' ? 'discover/tv' : 'discover/movie', {
			sort_by: 'vote_count.desc',
			include_adult: 'false',
			'vote_count.gte': votes,
			...params
		})
	});
	const once = (list: string, share: number, items: TmdbListItem[]): Source => ({
		list,
		kind: 'film',
		share,
		votes: IMPORT_VOTES,
		page: (n) => Promise.resolve(n === 1 ? items : null)
	});

	const query = arg('search')?.trim();
	const searched: TmdbListItem[] = [];
	if (query) {
		const hits = await tmdb.list('search/collection', { query, include_adult: 'false' });
		const id = hits.kind === 'found' ? hits.results.find((c) => !c.adult)?.id : undefined;
		const c = id ? await tmdb.collection(id) : null;
		if (c?.kind !== 'found') throw new Error(`no collection found for "${query}"`);
		searched.push(...(c.collection.parts ?? []));
		console.log(`search: ${c.collection.name}, ${searched.length} films`);
	}
	const gaps = (
		(await db.execute<TmdbListItem>(sql`
		select m.tmdb_id as id, max(m.title) as title, max(m.release_date)::text as release_date, max(m.votes) as vote_count
		from collection_members m
		where m.release_date <= current_date and m.votes >= ${IMPORT_VOTES}
			and not exists (select 1 from films f where f.tmdb_id = m.tmdb_id)
		group by m.tmdb_id order by max(m.votes) desc`)) as { rows: TmdbListItem[] }
	).rows;
	const held = new Set(
		(
			(await db.execute<{ key: string }>(sql`
			select x.key from films f, lateral (values
				(f.kind || ':' || coalesce(f.tmdb_tv_id, f.tmdb_id)),
				(case when f.tmdb_id is null and f.tmdb_tv_id is null then f.imdb_id end),
				(case when f.tmdb_id is null and f.tmdb_tv_id is null then f.id end)
			) as x(key) where x.key is not null`)) as { rows: { key: string }[] }
		).rows.map((r) => r.key)
	);

	// Network and studio numbers are TMDB's, checked by name on 2026-12-29. A smaller audience is enough where TMDB has few voters.
	const sources: Source[] = [
		...(searched.length ? [once('searched_franchise', searched.length, searched)] : []),
		once('franchise_gaps', 60, gaps),
		discover('show', 'netflix_series', 14, 200, { with_networks: 213 }),
		discover('show', 'disney_plus_series', 7, 100, { with_networks: 2739 }),
		discover('show', 'prime_video_series', 9, 150, { with_networks: 1024 }),
		discover('show', 'hbo_max_series', 9, 100, { with_networks: '49|3186|6783' }),
		discover('show', 'apple_tv_series', 8, 100, { with_networks: 2552 }),
		discover('show', 'hulu_series', 7, 100, { with_networks: 453 }),
		discover('show', 'viu_series', 5, 5, { with_networks: '5972|7237|2980|3547|4597' }),
		discover('show', 'iqiyi_series', 6, 10, { with_networks: 1330 }),
		discover('show', 'crunchyroll_series', 5, 20, { with_networks: 1112 }),
		discover('show', 'korean_drama', 25, 50, { with_original_language: 'ko', with_genres: 18 }),
		discover('show', 'philippine_series', 12, 3, { with_origin_country: 'PH' }),
		discover('show', 'anime_series', 18, 200, { with_genres: 16, with_original_language: 'ja' }),
		discover('show', 'animated_series', 8, 200, {
			with_genres: 16,
			with_original_language: 'en'
		}),
		discover('film', 'netflix_films', 14, 300, { with_companies: '178464|145174|185004|198834' }),
		// Disney's streaming films carry no mark of their own: its films since Disney+ opened stand in for them.
		discover('film', 'disney_films', 5, 200, {
			with_companies: 2,
			'primary_release_date.gte': '2019-11-12'
		}),
		discover('film', 'prime_video_films', 6, 200, { with_companies: '20580|210099' }),
		discover('film', 'hbo_films', 5, 100, { with_companies: '7429|158691' }),
		discover('film', 'apple_films', 5, 100, { with_companies: 194232 }),
		discover('film', 'hulu_films', 5, 100, { with_companies: 148042 }),
		discover('film', 'philippine_films', 20, 10, { with_original_language: 'tl' }),
		discover('film', 'korean_films', 10, 200, { with_original_language: 'ko' }),
		discover('film', 'anime_films', 10, 200, { with_original_language: 'ja', with_genres: 16 }),
		discover('film', 'animated_films', 12, 500, { with_genres: 16 }),
		discover('film', 'international_films', 12, 500, {
			with_original_language: 'es|fr|hi|it|de|zh|cn|th|id|pt|tr|da|sv|no'
		}),
		discover('film', 'known_films', 0, 500, {}, true)
	];

	const r = await pickCandidates(details, sources, held, total, now());
	const report = candidateReport(r, sources, [
		`Planning took ${l.stats.requests} TMDB requests. Importing takes about one per title, and one per new collection.`,
		'The database was only read.'
	]);
	const start = now().toISOString().slice(0, 19).replaceAll(':', '-');
	const dir = join('reports', 'catalog', `plan-${start}`);
	mkdirSync(dir, { recursive: true });
	// The byte order mark makes Excel read the file as UTF-8.
	writeFileSync(join(dir, 'candidates.csv'), `\ufeff${report.csv}`);
	writeFileSync(join(dir, 'left-out.csv'), `\ufeff${report.leftCsv}`);
	writeFileSync(join(dir, 'summary.md'), report.markdown);
	console.log(`plan: ${dir}, ${r.picks.length} titles, ${l.stats.requests} requests`);
}
