// Plans a catalog expansion for the owner to approve, then imports exactly what was approved. Needs DATABASE_URL and
// TMDB_READ_TOKEN in .env.
//   pnpm enrich:candidates [--films 170] [--shows 130]   reads only; writes reports/catalog/plan-<start>/
//       --search "name"        puts one film collection first, for a franchise no held film leads to
//       --named <file.csv>     titles people recommend (theme,title,year,kind): the missing ones go first, all are counted
//       --after <file.csv>     an approved plan that is not imported yet: its titles are not offered again
//       --batch 500 --first 1  size of each batch file, and the number of the first
//   pnpm enrich:candidates --import <file.csv>           imports those rows. Run it through catalog:batch, for its report
//   pnpm enrich:candidates --check <file.csv>            after an import: which of those titles lack a tier, poster, cast, embedding
//                                                        or collection, or look like a duplicate. Reads only
// Lists are evidence queries (a network, a studio, a language, a genre, a vote floor), never title lists.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import {
	checkImported,
	pickCandidates,
	readCandidates,
	type Source
} from '../../src/lib/server/enrich/candidates';
import { cell, tally } from '../../src/lib/server/enrich/batch-report';
import {
	parseOriginals,
	rank,
	roadmapCsv,
	roadmapSummary,
	type Evidence,
	type Origin
} from '../../src/lib/server/enrich/roadmap';
import { IMPORT_VOTES, syncCollections } from '../../src/lib/server/enrich/collections-run';
import { createTmdb, type TmdbListItem } from '../../src/lib/server/enrich/tmdb';
import { importOne } from '../../src/lib/server/enrich/tmdb-discover';
import { buildTmdbRelated } from '../../src/lib/server/enrich/tmdb-run';
import type { MediaKind } from '../../src/lib/types';
import { arg, connect, live, need, userAgent } from '../ingest/lib';
import { recordRun } from './lib';

const db = connect();
const l = live();
const tmdb = createTmdb({
	token: need('TMDB_READ_TOKEN'),
	fetch: l.fetch,
	sleep: l.sleep,
	now: l.now,
	gapMs: 30 // 33 a second; TMDB allows about 50
});
const now = () => new Date();
const details = (kind: MediaKind, id: number) =>
	kind === 'show' ? tmdb.show(id) : tmdb.details(id);

if (process.argv.includes('--import')) await run(arg('import') ?? '');
else if (process.argv.includes('--check'))
	console.log(
		JSON.stringify(
			await checkImported(db, readCandidates(readFileSync(arg('check') ?? '', 'utf8'))),
			null,
			2
		)
	);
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
	const size = (name: string, def: number) =>
		Math.min(Math.max(Number(arg(name, String(def))) || def, 1), 5000);
	const want = { film: size('films', 170), show: size('shows', 130) };
	const batch = size('batch', 500);
	const first = size('first', 1);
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
	const all = async (path: string, params: Record<string, string | number>, max: number) => {
		const page = pages(path, params);
		const out: TmdbListItem[] = [];
		for (let n = 1; n <= max; n++) {
			const items = await page(n);
			if (!items) break;
			out.push(...items);
		}
		return out;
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
	const once = (
		kind: MediaKind,
		list: string,
		share: number,
		votes: number,
		items: TmdbListItem[]
	): Source => ({
		list,
		kind,
		share,
		votes,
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
	const parts = (
		(await db.execute<TmdbListItem & { collection: string; coming: boolean }>(sql`
		select m.tmdb_id as id, max(m.title) as title, max(m.release_date)::text as release_date, max(m.votes) as vote_count,
			max(c.name) as collection, coalesce(max(m.release_date) > current_date, true) as coming
		from collection_members m join collections c on c.id = m.collection_id
		where (m.release_date is null or m.release_date > current_date or m.votes >= ${IMPORT_VOTES})
			and not exists (select 1 from films f where f.tmdb_id = m.tmdb_id)
		group by m.tmdb_id order by max(m.votes) desc nulls last`)) as {
			rows: (TmdbListItem & { collection: string; coming: boolean })[];
		}
	).rows;
	const gaps = parts.filter((p) => !p.coming);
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
	const [size0] = (
		(await db.execute<{ film: number; show: number }>(sql`
			select count(*) filter (where kind = 'film')::int as film, count(*) filter (where kind = 'show')::int as show
			from films`)) as { rows: { film: number; show: number }[] }
	).rows;
	const total0 = { film: size0.film, show: size0.show };
	const inCatalog = new Set(held);
	const after = arg('after');
	for (const a of after ? readCandidates(readFileSync(after, 'utf8')) : []) {
		if (!held.has(`${a.kind}:${a.tmdbId}`)) total0[a.kind]++;
		held.add(`${a.kind}:${a.tmdbId}`);
	}

	const today = now().toISOString().slice(0, 10);
	const daysFrom = (n: number) => new Date(+now() + n * 86_400_000).toISOString().slice(0, 10);
	const [named, wiki, ph] = await Promise.all([
		readNamed(arg('named')),
		originals(),
		philippines(all)
	]);
	const kw = async (names: string[]) =>
		(await Promise.all(names.map((n) => tmdb.keywordIds(n)))).flat().join('|') || '0';
	const [twist, psych, survival, time, tears] = await Promise.all([
		kw(['plot twist', 'twist ending']),
		kw(['psychological thriller']),
		kw(['survival', 'survival horror', 'stranded', 'death game']),
		kw(['time travel', 'time loop']),
		kw(['tearjerker', 'grief', 'terminal illness', 'loss of loved one'])
	]);
	const missing = (kind: MediaKind) =>
		named.filter((x) => x.kind === kind && x.item).map((x) => x.item);

	// Network, studio and genre numbers are TMDB's, checked by name on 2026-12-29. A smaller audience is enough where TMDB has few
	// voters. Shares are proportions of the plan; what a list cannot fill goes to the general one.
	const sources: Source[] = [
		once('film', 'searched_franchise', searched.length && 5000, IMPORT_VOTES, searched),
		once('film', 'recommended_films', 5000, 1, missing('film')),
		once('show', 'recommended_shows', 5000, 1, missing('show')),
		once('film', 'franchise_gaps', 5000, IMPORT_VOTES, gaps),
		discover('show', 'netflix_series', 14, 200, { with_networks: 213 }),
		discover('show', 'disney_plus_series', 7, 100, { with_networks: 2739 }),
		discover('show', 'prime_video_series', 9, 150, { with_networks: 1024 }),
		discover('show', 'hbo_max_series', 9, 100, { with_networks: '49|3186|6783' }),
		discover('show', 'apple_tv_series', 8, 100, { with_networks: 2552 }),
		discover('show', 'hulu_series', 7, 100, { with_networks: 453 }),
		discover('show', 'paramount_plus_series', 5, 50, { with_networks: 4330 }),
		discover('show', 'viu_series', 5, 5, { with_networks: '5972|7237|2980|3547|4597' }),
		discover('show', 'iqiyi_series', 6, 10, { with_networks: 1330 }),
		discover('show', 'crunchyroll_series', 5, 20, { with_networks: 1112 }),
		discover('show', 'korean_drama', 25, 20, { with_original_language: 'ko', with_genres: 18 }),
		discover('show', 'philippine_series', 12, 3, { with_origin_country: 'PH' }),
		discover('show', 'anime_series', 18, 200, { with_genres: 16, with_original_language: 'ja' }),
		discover('show', 'animated_series', 8, 200, {
			with_genres: 16,
			with_original_language: 'en'
		}),
		discover('show', 'recent_series', 8, 100, { 'first_air_date.gte': daysFrom(-550) }),
		discover('show', 'time_travel_series', 3, 100, { with_keywords: time }),
		discover('show', 'survival_series', 3, 100, { with_keywords: survival }),
		discover('show', 'mystery_series', 8, 200, { with_genres: 9648 }),
		once('show', 'philippines_streaming_series', 10, 200, ph.items.show),
		discover('show', 'known_series', 20, 200, {}, true),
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
		discover('film', 'recent_films', 10, 300, { 'primary_release_date.gte': daysFrom(-550) }),
		discover('film', 'plot_twist_films', 5, 300, { with_keywords: twist }),
		discover('film', 'psychological_films', 5, 300, { with_keywords: psych }),
		discover('film', 'survival_films', 5, 300, { with_keywords: survival }),
		discover('film', 'time_travel_films', 4, 300, { with_keywords: time }),
		discover('film', 'emotional_films', 5, 300, { with_keywords: tears, with_genres: 18 }),
		discover('film', 'mystery_films', 6, 500, { with_genres: 9648 }),
		discover('film', 'romance_films', 6, 500, { with_genres: 10749 }),
		discover('film', 'hidden_gem_films', 8, 300, {
			'vote_average.gte': 7.4,
			'vote_count.lte': 1500
		}),
		once('film', 'philippines_streaming_films', 10, 500, ph.items.film),
		discover('film', 'known_films', 50, 300, {}, true)
	];
	const pick = (kind: MediaKind) => {
		const mine = sources.filter((x) => x.kind === kind);
		const shares = mine.reduce((n, x) => n + (x.share < 5000 ? x.share : 0), 0);
		return pickCandidates(
			details,
			mine.map((x) => ({
				...x,
				share: x.share < 5000 ? Math.ceil((x.share * want[kind]) / shares) : x.share
			})),
			held,
			want[kind],
			now()
		);
	};
	const [films, shows] = await Promise.all([pick('film'), pick('show')]);
	const left = [...films.left, ...shows.left];

	const e: Evidence = {
		...wiki,
		gaps: new Set([...gaps, ...searched].map((g) => `film:${g.id}`)),
		named: new Map(named.flatMap((x) => (x.item ? [[`${x.kind}:${x.item.id}`, x.theme]] : []))),
		philippines: ph.on,
		now: now()
	};
	const ranked = rank([...films.picks, ...shows.picks], e);

	// Not offered for import: a title without an audience yet would only reach search. The weekly jobs bring these in.
	const coming = [
		...parts.filter((p) => p.coming).map((p) => ({ kind: 'film', on: p.collection, ...p })),
		...(
			await all(
				'discover/movie',
				{
					sort_by: 'popularity.desc',
					include_adult: 'false',
					'primary_release_date.gte': daysFrom(1),
					'primary_release_date.lte': daysFrom(365)
				},
				5
			)
		).map((p) => ({ kind: 'film', on: '', ...p })),
		...(
			await all(
				'discover/tv',
				{
					sort_by: 'popularity.desc',
					include_adult: 'false',
					'first_air_date.gte': daysFrom(1),
					'first_air_date.lte': daysFrom(365)
				},
				5
			)
		).map((p) => ({ kind: 'show', on: '', ...p }))
	].filter((p, i, a) => !p.adult && a.findIndex((q) => q.kind === p.kind && q.id === p.id) === i);

	const picked = new Set(ranked.map((c) => `${c.kind}:${c.tmdbId}`));
	const refused = new Map(left.map((l) => [`${l.kind}:${l.tmdbId}`, l.reason]));
	const answer = named.map((x) => {
		const key = x.item ? `${x.kind}:${x.item.id}` : '';
		const state = !key
			? 'not found on TMDB by title and year'
			: inCatalog.has(key)
				? 'held'
				: held.has(key)
					? 'approved, not imported yet'
					: picked.has(key)
						? 'planned'
						: (refused.get(key) ?? 'not planned');
		return { ...x, state: /^already held/.test(state) ? 'held' : state };
	});
	const themes = [...new Set(answer.map((a) => a.theme))];
	const n = (theme: string, state: RegExp) =>
		answer.filter((a) => a.theme === theme && state.test(a.state)).length;

	const csv = roadmapCsv(ranked, left, e, batch, first);
	const summary = [
		roadmapSummary(ranked, left, e, {
			batch,
			first,
			held: total0,
			notes: [
				`Planning took ${l.stats.requests} requests. Importing takes about one TMDB request per title, and one per new collection.`,
				'The database was only read.'
			]
		}),
		...(themes.length
			? [
					'## What people recommend by name\n',
					'| Asked for | Titles | Held | Planned | Refused or not found |\n| --- | --- | --- | --- | --- |',
					...themes.map(
						(t) =>
							`| ${t} | ${n(t, /./)} | ${n(t, /^held/)} | ${n(t, /^(planned|approved)/)} | ${n(t, /^(?!held|planned|approved)/)} |`
					)
				]
			: []),
		''
	].join('\n');
	const start = now().toISOString().slice(0, 19).replaceAll(':', '-');
	const dir = join('reports', 'catalog', `plan-${start}`);
	mkdirSync(dir, { recursive: true });
	// The byte order mark makes Excel read the file as UTF-8.
	const save = (name: string, text: string) => writeFileSync(join(dir, name), `\ufeff${text}`);
	const rows = (head: string, list: (string | number | null | undefined)[][]) =>
		[head, ...list.map((r) => r.map(cell).join(','))].join('\r\n') + '\r\n';
	save('candidates.csv', csv.all);
	for (const b of csv.batches) save(`batch-${String(b.n).padStart(2, '0')}.csv`, b.csv);
	save('left-out.csv', csv.left);
	save(
		'upcoming.csv',
		rows(
			'media_type,tmdb_id,title,release_date,franchise,held',
			coming.map((c) => [
				c.kind,
				c.id,
				c.title,
				c.release_date ?? 'no date',
				c.on,
				held.has(`${c.kind}:${c.id}`) ? 'yes' : 'no'
			])
		)
	);
	if (answer.length)
		save(
			'recommended.csv',
			rows(
				'asked_for,title,year,media_type,tmdb_id,state',
				answer.map((a) => [a.theme, a.title, a.year, a.kind, a.item?.id, a.state])
			)
		);
	writeFileSync(join(dir, 'summary.md'), summary);
	console.log(
		`plan ${today}: ${dir}, ${ranked.length} titles, ${left.length} left out, ${l.stats.requests} requests`
	);
}

function plain(s: string) {
	return s
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.replace(/&/g, 'and')
		.replace(/[^\p{L}\p{N}]+/gu, '');
}

/** Titles people recommend, found on TMDB by exact title, and by year when one is given. Never a guess: no match is said. */
async function readNamed(file?: string) {
	if (!file) return [];
	const [, ...lines] = readFileSync(file, 'utf8')
		.replace(/^\ufeff/, '')
		.trim()
		.split(/\r?\n/);
	const rows = lines.map((x) => {
		const m = /^([^,]+),(?:"([^"]+)"|([^,]+)),(\d{4})?,(film|show)\s*$/.exec(x);
		if (!m) throw new Error(`malformed row in ${file}: ${x}`);
		return {
			theme: m[1],
			title: m[2] ?? m[3],
			year: m[4] ? Number(m[4]) : null,
			kind: m[5] as MediaKind
		};
	});
	return Promise.all(
		rows.map(async (r) => {
			const find = async (params: Record<string, string | number>, near: boolean) => {
				const hits = await tmdb.list(r.kind === 'show' ? 'search/tv' : 'search/movie', {
					query: r.title,
					include_adult: 'false',
					...params
				});
				return (hits.kind === 'found' ? hits.results : [])
					.filter(
						(i) =>
							plain(i.title ?? '') === plain(r.title) &&
							(!near || !r.year || Math.abs(Number(i.release_date?.slice(0, 4)) - r.year) <= 1)
					)
					.sort((a, b) => (b.vote_count ?? 0) - (a.vote_count ?? 0))[0];
			};
			// The dates in a search are the American ones, so a film from elsewhere is asked for again by its first release.
			const item =
				(await find({}, true)) ??
				(r.year && r.kind === 'film'
					? await find({ primary_release_year: r.year }, false)
					: undefined);
			return { ...r, item };
		})
	);
}

/** Which subscription services have a title in the Philippines, from TMDB's watch data, which JustWatch supplies. */
async function philippines(
	all: (
		path: string,
		params: Record<string, string | number>,
		max: number
	) => Promise<TmdbListItem[]>
) {
	// Checked by name on 2026-12-29. Disney+, iQIYI, Hulu and Paramount+ are not in TMDB's list for the Philippines.
	const services: [string, number][] = [
		['Netflix', 8],
		['Prime Video', 119],
		['Apple TV', 350],
		['HBO Max', 1899],
		['Viu', 158],
		['Crunchyroll', 283],
		['iWant', 511]
	];
	const on = new Map<string, string[]>();
	const items: Record<MediaKind, TmdbListItem[]> = { film: [], show: [] };
	await Promise.all(
		services.flatMap(([name, id]) =>
			(['film', 'show'] as const).map(async (kind) => {
				const found = await all(
					kind === 'show' ? 'discover/tv' : 'discover/movie',
					{
						sort_by: 'vote_count.desc',
						include_adult: 'false',
						watch_region: 'PH',
						with_watch_providers: id,
						with_watch_monetization_types: 'flatrate',
						'vote_count.gte': name === 'Viu' || name === 'iWant' ? 5 : 100
					},
					100
				);
				for (const i of found) {
					const key = `${kind}:${i.id}`;
					if (!on.has(key)) items[kind].push(i);
					on.set(key, [...(on.get(key) ?? []), name].sort());
				}
			})
		)
	);
	for (const k of ['film', 'show'] as const)
		items[k].sort((a, b) => (b.vote_count ?? 0) - (a.vote_count ?? 0));
	return { on, items };
}

/** Whose original a title is, from Wikipedia's lists (CC BY-SA; used to check, not copied). One request at a time, as it asks. */
async function originals() {
	const api = async (p: Record<string, string>) => {
		const q = new URLSearchParams({ format: 'json', formatversion: '2', maxlag: '5', ...p });
		for (let tries = 0; ; tries++) {
			const res = await l.fetch(`https://en.wikipedia.org/w/api.php?${q}`, {
				headers: { 'user-agent': userAgent() }
			});
			const body = (await res.json().catch(() => null)) as {
				error?: { code: string };
				query?: {
					allpages?: { title: string }[];
					pages?: { title: string; pageprops?: { wikibase_item?: string } }[];
					normalized?: { from: string; to: string }[];
					redirects?: { from: string; to: string }[];
				};
				parse?: { wikitext: string };
			} | null;
			if (res.ok && body && !body.error) return body;
			if (tries === 3) throw new Error(`wikipedia: ${body?.error?.code ?? res.status}`);
			await l.sleep(2000 * (tries + 1));
		}
	};
	const lists: [service: string, prefix: string, status?: string][] = [
		['Netflix', 'List of Netflix original'],
		['Netflix', 'List of ended Netflix original'],
		['Netflix', 'List of Netflix exclusive international distribution', 'exclusive distribution'],
		['Netflix', 'List of most-watched Netflix original programming', 'most watched'],
		['Disney+', 'List of Disney+ original'],
		['Prime Video', 'List of Amazon Prime Video original'],
		['Prime Video', 'List of ended Amazon Prime Video original'],
		['Prime Video', 'List of Amazon Prime Video exclusive', 'exclusive distribution'],
		['Apple TV', 'List of Apple TV original'],
		['HBO Max', 'List of HBO Max original'],
		['HBO Max', 'List of HBO Max exclusive', 'exclusive distribution'],
		['HBO', 'List of HBO original'],
		['HBO', 'List of HBO Films films'],
		['Hulu', 'List of Hulu original'],
		['Hulu', 'List of ended Hulu original'],
		['Hulu', 'List of Hulu exclusive', 'exclusive distribution'],
		['iQIYI', 'List of iQIYI original'],
		['Paramount+', 'List of Paramount+ original']
	];
	const found: { page: string; service: string; status: string }[] = [];
	for (const [service, prefix, fixed] of lists) {
		const pages = await api({
			action: 'query',
			list: 'allpages',
			apprefix: prefix,
			aplimit: '50',
			apfilterredir: 'nonredirects'
		});
		for (const { title } of pages.query?.allpages ?? []) {
			const text = await api({ action: 'parse', page: title, prop: 'wikitext' });
			for (const x of parseOriginals(text.parse?.wikitext ?? ''))
				found.push({ page: x.page, service, status: fixed ?? x.status });
		}
	}
	const ids = new Map<string, string>();
	const names = [...new Set(found.map((f) => f.page))];
	for (let i = 0; i < names.length; i += 50) {
		const r = await api({
			action: 'query',
			prop: 'pageprops',
			ppprop: 'wikibase_item',
			redirects: '1',
			titles: names.slice(i, i + 50).join('|')
		});
		const to = new Map(
			[...(r.query?.normalized ?? []), ...(r.query?.redirects ?? [])].map((x) => [x.from, x.to])
		);
		const id = new Map((r.query?.pages ?? []).map((p) => [p.title, p.pageprops?.wikibase_item]));
		for (const name of names.slice(i, i + 50)) {
			let end = name;
			for (let hop = 0; hop < 3 && to.has(end); hop++) end = to.get(end)!;
			const q = id.get(end);
			if (q) ids.set(name, q);
		}
	}
	const origins = new Map<string, Origin>();
	const mostWatched = new Set<string>();
	for (const f of found) {
		const id = ids.get(f.page);
		if (!id) continue;
		if (f.status === 'most watched') mostWatched.add(id);
		// A service's own original outranks another service's right to distribute it.
		else if (
			!origins.has(id) ||
			(f.status === 'original' && origins.get(id)!.status !== 'original')
		)
			origins.set(id, { service: f.service, status: f.status });
	}
	const perService = tally([...origins.values()], (o) => [o.service])
		.map((x) => x.join(' '))
		.join(', ');
	console.log(`wikipedia: ${names.length} listed titles; with a Wikidata id: ${perService}`);
	const services = new Set([
		'Netflix',
		'Disney+',
		'Prime Video',
		'Apple TV',
		'HBO',
		'HBO Max',
		'Max',
		'Hulu',
		'Viu',
		'iQiyi',
		'Paramount+',
		'Crunchyroll'
	]);
	return { origins, mostWatched, services };
}
