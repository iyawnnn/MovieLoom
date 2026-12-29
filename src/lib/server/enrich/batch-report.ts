// The import report of a catalog batch (docs/DEVELOPMENT.md): a snapshot before the jobs, one after, and the difference
// as CSV and Markdown. A title present only afterwards is new; one whose stored fields changed is updated. Popularity and
// fetch times change on every run and do not count. Jobs only, like everything else in enrich/.
import { sql } from 'drizzle-orm';
import type { Db } from '../db/types';
import { IMPORT_VOTES } from './collections-run';

/** The groups an update is reported under. Each is a hash of the stored fields it covers. */
const CHANGES = ['details', 'tier', 'rating', 'seasons', 'artwork', 'trailers'] as const;

type Title = Record<(typeof CHANGES)[number], string | null> & {
	id: string;
	kind: 'film' | 'show';
	number: number | null;
	title: string;
	year: number | null;
	countries: string[];
	languages: string[];
	genres: string[];
	original_language: string | null;
	vote_average: number | null;
	vote_count: number | null;
	certification: string | null;
};

type Missing = { title: string; year: number | null; kind: string; reason: string };

type Franchise = {
	id: string;
	kind: 'franchise' | 'collection';
	name: string;
	held: number;
	total: number;
	missing: Missing[];
};

export type Snapshot = {
	/** The database's clock, so job_runs can be matched against it. */
	at: string;
	titles: Title[];
	franchises: Franchise[];
	counts: Record<string, number>;
	bytes: number;
	neurons: number;
	youtube: { units: number; searches: number };
};

export type Meter = Record<
	string,
	{ requests: number; failed: number; sent: number; received: number }
>;

export type BatchInfo = {
	jobs: { spec: string; code: number }[];
	/** The job_runs rows the batch wrote. */
	runs: { job: string; status: string; stats: unknown }[];
	meters: Meter[];
	/** What the batch itself has to say, such as a job it did not start. */
	notes?: string[];
};

const isDatabase = (host: string) => host.endsWith('.neon.tech');
/** Bytes the jobs read from the database so far. */
export const databaseBytes = (meters: Meter[]) =>
	meters
		.flatMap((m) => Object.entries(m))
		.reduce((n, [host, h]) => n + (isDatabase(host) ? h.received : 0), 0);

/** `since` is the UTC day the batch started: usage counters are read from there on. */
export async function snapshot(db: Db, since: string): Promise<Snapshot> {
	const rows = async <T>(q: ReturnType<typeof sql>) =>
		((await db.execute(q)) as { rows: T[] }).rows;

	const titles = await rows<Title>(sql`
		select f.id, f.kind, case when f.kind = 'show' then f.tmdb_tv_id else f.tmdb_id end as number,
			coalesce(f.title_en, f.title_original) as title, f.year, f.countries, f.languages, f.genres,
			t.original_language, t.vote_average, t.vote_count, t.certification,
			md5(row(f.title_original, f.title_en, f.title_tl, f.year, f.release_date, f.runtime, f.countries, f.languages,
				f.genres, f.synopsis, f.imdb_id, f.tmdb_id, f.tmdb_tv_id, f.trakt_id, t.overview, t.tagline, t.keywords,
				t."cast", t.directors, t.certification, t.status)::text) as details,
			md5(row(f.tier, f.mature)::text) as tier,
			md5(row(t.vote_average, t.vote_count)::text) as rating,
			md5(row(d.seasons, d.episodes, d.last_air_date, d.ended)::text) as seasons,
			i.hash as artwork, v.hash as trailers
		from films f
		left join film_tmdb t on t.film_id = f.id
		left join show_details d on d.film_id = f.id
		left join (select film_id, md5(string_agg(kind::text || provider::text || coalesce(source_url, ''), ',' order by kind, provider)) as hash
			from images group by film_id) i on i.film_id = f.id
		left join (select film_id, md5(string_agg(video_id || status::text, ',' order by video_id)) as hash
			from trailers group by film_id) v on v.film_id = f.id
		order by title, f.id`);

	// A franchise is complete when every released film and show it places is held; specials and shorts have no page.
	const entries = await rows<{
		id: string;
		name: string;
		title: string | null;
		year: number | null;
		type: string | null;
		held: boolean;
		out: boolean;
	}>(sql`
		select f.slug as id, f.name, e.title, e.year, e.type, e.film_id is not null as held,
			(e.release_date is null or e.release_date <= current_date) as out
		from franchises f left join franchise_entries e on e.franchise_slug = f.slug
		order by f.name, f.slug, e.position`);
	const members = await rows<{
		id: number;
		name: string;
		title: string;
		year: number | null;
		votes: number;
		held: boolean;
		out: boolean;
	}>(sql`
		select c.id, c.name, m.title, extract(year from m.release_date)::int as year, m.votes,
			exists (select 1 from films f where f.tmdb_id = m.tmdb_id) as held,
			coalesce(m.release_date <= current_date, false) as out
		from collections c join collection_members m on m.collection_id = c.id
		order by c.name, c.id, m.release_date, m.tmdb_id`);

	const sets = new Map<string, Franchise>();
	const set = (kind: Franchise['kind'], id: string, name: string) => {
		const key = `${kind}:${id}`;
		let f = sets.get(key);
		if (!f) sets.set(key, (f = { id, kind, name, held: 0, total: 0, missing: [] }));
		return f;
	};
	const count = (f: Franchise, held: boolean, expected: boolean, missing: Missing) => {
		if (expected) {
			f.total++;
			if (held) f.held++;
		}
		if (!held) f.missing.push(missing);
	};
	for (const e of entries) {
		const f = set('franchise', e.id, e.name);
		if (e.title === null || e.type === null) continue;
		const paged = e.type === 'film' || e.type === 'tv';
		const upcoming = !e.out || e.type === 'upcoming';
		count(f, e.held, paged && !upcoming, {
			title: e.title,
			year: e.year,
			kind: e.type,
			reason: upcoming
				? 'not released yet'
				: paged
					? 'not in the catalog'
					: `a ${e.type} has no page by design`
		});
	}
	for (const m of members)
		count(set('collection', String(m.id), m.name), m.held, m.out, {
			title: m.title,
			year: m.year,
			kind: 'film',
			reason: !m.out
				? 'not released yet'
				: m.votes < IMPORT_VOTES
					? `below the import floor of ${IMPORT_VOTES} TMDB votes`
					: 'not imported yet (run limit, or enrich:collections did not run)'
		});

	// Neurons are stored x 100 (ai/store.ts).
	const [n] = await rows<Record<string, string | number>>(sql`
		select now()::text as at, pg_database_size(current_database()) as bytes,
			(select count(*) from franchises) as franchises, (select count(*) from collections) as collections,
			(select count(*) from people) as people, (select count(*) from images) as images,
			(select count(*) from trailers) as trailers,
			(select coalesce(sum(ai_neurons), 0) from usage where scope = 'neurons' and day >= ${since}) as neurons,
			(select coalesce(sum(yt_units), 0) from usage where day >= ${since}) as units,
			(select coalesce(sum(yt_searches), 0) from usage where day >= ${since}) as searches`);

	const of = (kind: Title['kind']) => titles.filter((t) => t.kind === kind).length;
	return {
		at: String(n.at),
		titles,
		franchises: [...sets.values()],
		counts: {
			films: of('film'),
			shows: of('show'),
			franchises: Number(n.franchises),
			collections: Number(n.collections),
			people: Number(n.people),
			images: Number(n.images),
			trailers: Number(n.trailers)
		},
		bytes: Number(n.bytes),
		neurons: Number(n.neurons) / 100,
		youtube: { units: Number(n.units), searches: Number(n.searches) }
	};
}

const COLUMNS = [
	'section',
	'change',
	'name',
	'media_type',
	'year',
	'language',
	'countries',
	'genres',
	'tmdb_rating',
	'tmdb_votes',
	'certification',
	'id',
	'reason',
	'before',
	'after'
] as const;

type Row = Partial<Record<(typeof COLUMNS)[number], string | number | null>>;

export function cell(v: string | number | null | undefined): string {
	let s = v == null ? '' : String(v);
	// A title from a provider must not run as a formula in a spreadsheet.
	if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
	return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

const languageNames = new Intl.DisplayNames(['en'], { type: 'language' });
function language(t: Title): string {
	try {
		if (t.original_language) return languageNames.of(t.original_language) ?? t.original_language;
	} catch {
		return t.original_language!;
	}
	return t.languages[0] ?? 'unknown';
}

const titleRow = (change: string, t: Title, reason = ''): Row => ({
	section: 'title',
	change,
	name: t.title,
	media_type: t.kind,
	year: t.year,
	language: language(t),
	countries: t.countries.join('; '),
	genres: t.genres.join('; '),
	// Shown only from 5 votes, as everywhere else (docs/PROVIDERS.md).
	tmdb_rating: (t.vote_count ?? 0) >= 5 ? (t.vote_average?.toFixed(1) ?? '') : '',
	tmdb_votes: t.vote_count,
	certification: t.certification,
	id: t.id,
	reason
});

export function tally<T>(items: T[], keys: (t: T) => string[]): [string, number][] {
	const n = new Map<string, number>();
	for (const item of items) for (const k of keys(item)) n.set(k, (n.get(k) ?? 0) + 1);
	return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

type JobStats = {
	skipped?: { list?: string; tmdbId?: number; id?: string; title: string; reason: string }[];
	failures?: string[];
	collections?: { failures?: string[] } | null;
	franchise?: { notOnTmdb?: string[]; failed?: string[] };
	stoppedBy?: string | null;
};

/** What the jobs listed but did not import. A title another list or job imported after all is left out. */
function leftOut(runs: BatchInfo['runs'], held: Set<string>): { rows: Row[]; notes: string[] } {
	const out = new Map<string, Row>();
	const notes: string[] = [];
	for (const { job, status, stats } of runs) {
		const st = (stats ?? {}) as JobStats;
		const media = job === 'enrich:shows' ? 'show' : 'film';
		const add = (key: string, row: Row) => {
			if (!out.has(key)) out.set(key, { section: 'skipped', change: job, ...row });
		};
		for (const k of st.skipped ?? []) {
			if (k.tmdbId != null && k.reason !== 'adult' && held.has(`${media}:${k.tmdbId}`)) continue;
			const id = k.tmdbId != null ? `tmdb:${media}:${k.tmdbId}` : (k.id ?? '');
			add(id, { name: k.title, media_type: media, id, reason: k.reason });
		}
		for (const qid of st.franchise?.notOnTmdb ?? [])
			add(qid, { media_type: 'show', id: qid, reason: 'franchise show not found on TMDB' });
		for (const why of [
			...(st.failures ?? []),
			...(st.collections?.failures ?? []),
			...(st.franchise?.failed ?? [])
		])
			add(`${job} ${why}`, { reason: `failed: ${why}` });
		if (st.stoppedBy === 'rate_limited')
			notes.push(`${job} hit a rate limit and stopped: titles after that point were not examined.`);
		if (status !== 'succeeded') notes.push(`${job} recorded status "${status}".`);
	}
	return { rows: [...out.values()], notes };
}

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;
/** Rows of a long list in the summary; the CSV always has all of them. */
const TOP = 15;

export function table(head: string[], rows: (string | number)[][]): string {
	if (!rows.length) return 'None.';
	const line = (r: (string | number)[]) =>
		`| ${r.map((c) => String(c).replaceAll('|', '\\|')).join(' | ')} |`;
	return [line(head), line(head.map(() => '---')), ...rows.map(line)].join('\n');
}

export function buildReport(
	before: Snapshot,
	after: Snapshot,
	info: BatchInfo
): { csv: string; markdown: string; counts: Record<string, number> } {
	const was = new Map(before.titles.map((t) => [t.id, t]));
	const added = after.titles.filter((t) => !was.has(t.id));
	const updated = after.titles.flatMap((t) => {
		const old = was.get(t.id);
		const changed = old ? CHANGES.filter((c) => old[c] !== t[c]) : [];
		return changed.length ? [{ t, changed }] : [];
	});
	const now = new Set(after.titles.map((t) => t.id));
	const removed = before.titles.filter((t) => !now.has(t.id));

	const rows: Row[] = [
		...added.map((t) => titleRow('new', t)),
		...updated.map(({ t, changed }) => titleRow('updated', t, changed.join('; '))),
		...removed.map((t) => titleRow('removed', t))
	];

	const breakdowns = [
		['Language', tally(added, (t) => [language(t)])],
		['Media type', tally(added, (t) => [t.kind])],
		['Genre', tally(added, (t) => (t.genres.length ? t.genres : ['unknown']))]
	] as const;
	for (const [name, counts] of breakdowns)
		for (const [value, n] of counts)
			rows.push({
				section: 'breakdown',
				change: 'new',
				name: value,
				reason: name.toLowerCase(),
				after: n
			});

	const key = (f: Franchise) => `${f.kind}:${f.id}`;
	const complete = (f: Franchise | undefined) => !!f && f.total > 0 && f.held === f.total;
	const old = new Map(before.franchises.map((f) => [key(f), f]));
	const franchises = after.franchises.flatMap((f) => {
		const prev = old.get(key(f));
		const change = [!prev && 'new', complete(f) && !complete(prev) && 'completed']
			.filter(Boolean)
			.join(' and ');
		return change ? [{ f, change, was: prev ? `${prev.held}/${prev.total}` : '' }] : [];
	});
	for (const { f, change, was: had } of franchises)
		rows.push({
			section: 'franchise',
			change,
			name: f.name,
			media_type: f.kind,
			id: f.id,
			before: had,
			after: `${f.held}/${f.total}`
		});

	const missing = after.franchises.flatMap((f) => f.missing.map((m) => ({ f, m })));
	for (const { f, m } of missing)
		rows.push({
			section: 'missing',
			change: f.name,
			name: m.title,
			media_type: m.kind,
			year: m.year,
			id: f.id,
			reason: m.reason
		});

	const held = new Set(after.titles.map((t) => `${t.kind}:${t.number}`));
	const skipped = leftOut(info.runs, held);
	rows.push(...skipped.rows);

	const counts = Object.keys(after.counts).map(
		(k) => [k, before.counts[k] ?? 0, after.counts[k]] as const
	);
	for (const [name, b, a] of counts) rows.push({ section: 'count', name, before: b, after: a });

	const hosts: Meter = {};
	for (const m of info.meters)
		for (const [host, h] of Object.entries(m)) {
			// The database host name identifies the project, so it is not repeated in a report.
			const t = (hosts[isDatabase(host) ? 'database (Neon)' : host] ??= {
				requests: 0,
				failed: 0,
				sent: 0,
				received: 0
			});
			for (const k of ['requests', 'failed', 'sent', 'received'] as const) t[k] += h[k];
		}
	const neurons = Math.round((after.neurons - before.neurons) * 100) / 100;
	const units = after.youtube.units - before.youtube.units;
	const searches = after.youtube.searches - before.youtube.searches;
	for (const [host, h] of Object.entries(hosts)) {
		const use = (name: string, value: number) =>
			rows.push({ section: 'consumption', change: host, name, after: value });
		use('requests', h.requests);
		use('failed requests', h.failed);
		use('bytes sent', h.sent);
		use('bytes received', h.received);
	}
	rows.push(
		{ section: 'consumption', name: 'database bytes', before: before.bytes, after: after.bytes },
		{ section: 'consumption', name: 'AI neurons', after: neurons },
		{ section: 'consumption', name: 'YouTube units', after: units },
		{ section: 'consumption', name: 'YouTube searches', after: searches }
	);

	const csv = [COLUMNS.join(','), ...rows.map((r) => COLUMNS.map((c) => cell(r[c])).join(','))]
		.join('\r\n')
		.concat('\r\n');

	const notes = [
		...(info.notes ?? []),
		...skipped.notes,
		...info.jobs.filter((j) => j.code).map((j) => `\`${j.spec}\` exited with code ${j.code}.`),
		...(info.jobs.some((j) => j.spec.startsWith('ingest:franchises'))
			? []
			: ['Franchise links only change when ingest:franchises runs, and it was not in this batch.']),
		'Anything the live app imported or spent on this database during the batch is counted too.',
		'Bytes are decoded response sizes, more than a compressed transfer used. The two snapshots are not counted.',
		'Database size is the current data, without Neon history.',
		'Each job records at most its first 50 failures.'
	];
	const franchiseList = (change: 'new' | 'completed') => {
		const list = franchises.filter((x) => x.change.includes(change));
		const names = list.slice(0, TOP).map((x) => `${x.f.name} (${x.f.held}/${x.f.total})`);
		const more = list.length > TOP ? `, and ${list.length - TOP} more` : '';
		return list.length ? `${list.length}: ${names.join(', ')}${more}` : 'none';
	};
	const byReason = (list: string[]) =>
		table(
			['Reason', 'Titles'],
			tally(list, (r) => [r.startsWith('failed:') ? 'failed' : r])
		);

	const markdown = `# Catalog import report

Batch started ${before.at}. Jobs: ${info.jobs.map((j) => `\`${j.spec}\``).join(', ')}. Every title is in \`report.csv\`.

- New titles: ${added.length}
- Updated records: ${updated.length}
- Removed records: ${removed.length}

## New titles

${
	added.length
		? `${breakdowns.map(([name, c]) => table([name, 'New'], c.slice(0, TOP))).join('\n\n')}\n\nA title counts once under each of its genres.`
		: 'None.'
}

## Updates to existing records

${table(
	['Changed', 'Titles'],
	tally(updated, (u) => u.changed)
)}

## Franchises and collections

- Newly added: ${franchiseList('new')}
- Newly completed: ${franchiseList('completed')}

## Missing franchise titles

${byReason(missing.map((x) => x.m.reason))}

## Skipped by the import jobs

${byReason(skipped.rows.map((r) => String(r.reason)))}

## Catalog counts

${table(
	['Count', 'Before', 'After'],
	counts.map((c) => [...c])
)}

## Consumption

${table(
	['Host', 'Requests', 'Failed', 'Sent', 'Received'],
	Object.entries(hosts).map(([host, h]) => [host, h.requests, h.failed, mb(h.sent), mb(h.received)])
)}

- Database size: ${mb(before.bytes)} before, ${mb(after.bytes)} after
- AI neurons: ${neurons}
- YouTube: ${units} units, ${searches} searches

## Notes

${notes.map((n) => `- ${n}`).join('\n')}
`;
	const failed = skipped.rows.filter((x) => String(x.reason).startsWith('failed:')).length;
	return {
		csv,
		markdown,
		counts: {
			added: added.length,
			updated: updated.length,
			removed: removed.length,
			skipped: skipped.rows.length - failed,
			failed
		}
	};
}
