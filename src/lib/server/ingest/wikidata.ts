// Wikidata ingest core. Everything with side effects is injected: fetch, sleep, now. No env, no globals.
// WDQS rules: serial, contact User-Agent, <= 150 req/min, honour Retry-After on 429/503; 502/504 are transient.
import { desc, eq, inArray, sql } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import * as s from '../db/schema';
import type { Db } from '../db/types';
import { isAdult } from '../policy/tier';
import { norm } from './match';

export const WDQS_ENDPOINT = 'https://query.wikidata.org/sparql';

type Fetch = (url: string | URL | Request, init?: RequestInit) => Promise<Response>;
export type Binding = Record<string, { type?: string; value: string }>;
export type Limiter = { next: number };
const defaultLimiter: Limiter = { next: 0 };

export type SparqlOptions = {
	fetch: Fetch;
	/** Must carry a contact URL, never a personal email. */
	userAgent: string;
	sleep: (ms: number) => Promise<void>;
	now: () => number;
	maxPerMinute?: number;
	retries?: number;
	endpoint?: string;
	/** Shared pacing state; pass one per process/test. Defaults to a module-wide limiter. */
	limiter?: Limiter;
};

const BACKOFF_BASE_MS = 1000;

function retryAfterMs(res: Response, now: number): number {
	const h = res.headers.get('Retry-After');
	if (!h) return 0;
	const secs = Number(h);
	if (Number.isFinite(secs)) return Math.max(0, secs * 1000);
	const at = Date.parse(h);
	return Number.isNaN(at) ? 0 : Math.max(0, at - now);
}

export async function runSparql(query: string, o: SparqlOptions): Promise<Binding[]> {
	const { maxPerMinute = 150, retries = 4, limiter = defaultLimiter } = o;
	const gap = 60_000 / maxPerMinute; // even spacing: any 60 s window holds <= maxPerMinute starts
	for (let attempt = 0; ; attempt++) {
		const start = Math.max(o.now(), limiter.next);
		if (start > o.now()) await o.sleep(start - o.now());
		limiter.next = start + gap;
		const res = await o.fetch(o.endpoint ?? WDQS_ENDPOINT, {
			method: 'POST',
			headers: {
				'User-Agent': o.userAgent,
				Accept: 'application/sparql-results+json',
				'Content-Type': 'application/x-www-form-urlencoded'
			},
			body: new URLSearchParams({ query }).toString()
		});
		if (res.ok) {
			let json: { results?: { bindings?: Binding[] } };
			try {
				json = (await res.json()) as typeof json;
			} catch (e) {
				// A body cut off mid-stream is transient, like a 5xx: retry the same query.
				if (attempt >= retries) throw e;
				await o.sleep(BACKOFF_BASE_MS * 2 ** attempt);
				continue;
			}
			// A body without a bindings array is a malformed answer, not "no results": treating it as empty would erase facts.
			if (!Array.isArray(json.results?.bindings))
				throw new Error('WDQS answer has no results.bindings');
			return json.results.bindings;
		}
		if (![429, 502, 503, 504].includes(res.status))
			throw new Error(
				`WDQS request failed: HTTP ${res.status} ${(await res.text()).replace(/\s+/g, ' ').slice(0, 160)}`.trim()
			);
		if (attempt >= retries) throw new Error(`WDQS HTTP ${res.status} after ${retries} retries`);
		await o.sleep(Math.max(retryAfterMs(res, o.now()), BACKOFF_BASE_MS * 2 ** attempt));
	}
}

// ---- queries -------------------------------------------------------------------------------------------------------

const QID = /^Q\d+$/;
const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const PH = 'Q928';

/** Every fact is its own UNION branch so multi-valued fields never multiply rows; normalizeBindings merges them. */
const detailBlocks = `
  ?film schema:dateModified ?modified.
  { ?film wdt:P345 ?imdb } UNION { ?film wdt:P1476 ?titleOriginal }
  UNION { ?film rdfs:label ?labelEn FILTER(lang(?labelEn) = "en") }
  UNION { ?film rdfs:label ?labelTl FILTER(lang(?labelTl) = "tl") }
  UNION { ?film skos:altLabel ?alt FILTER(lang(?alt) IN ("en", "tl")) }
  UNION { ?film schema:description ?desc FILTER(lang(?desc) = "en") }
  UNION { ?film wdt:P577 ?date } UNION { ?film wdt:P2047 ?runtime }
  UNION { ?film wdt:P495 ?c. ?c rdfs:label ?countryLabel FILTER(lang(?countryLabel) = "en") }
  UNION { ?film wdt:P364 ?l. ?l rdfs:label ?languageLabel FILTER(lang(?languageLabel) = "en") }
  UNION { ?film wdt:P136 ?g. ?g rdfs:label ?genreLabel FILTER(lang(?genreLabel) = "en") }
  UNION { ?film wdt:P57 ?director. ?director rdfs:label ?directorLabel FILTER(lang(?directorLabel) = "en") }
  UNION { ?film wdt:P161 ?cast. ?cast rdfs:label ?castLabel FILTER(lang(?castLabel) = "en") }
  UNION { ?film wdt:P179 ?series. ?series rdfs:label ?seriesLabel FILTER(lang(?seriesLabel) = "en") }
  UNION { ?film wdt:P166 ?a. ?a rdfs:label ?awardLabel FILTER(lang(?awardLabel) = "en") }
  UNION { ?film wdt:P750 ?d. ?d rdfs:label ?distributorLabel FILTER(lang(?distributorLabel) = "en") }
  UNION { ?film wikibase:sitelinks ?sitelinks }`;

const SELECT =
	'SELECT ?film ?imdb ?titleOriginal ?labelEn ?labelTl ?alt ?desc ?date ?runtime ?countryLabel ?languageLabel ?genreLabel ' +
	'?director ?directorLabel ?cast ?castLabel ?series ?seriesLabel ?awardLabel ?distributorLabel ?sitelinks ?modified';

/** (a) Films by QID batch: the benchmark ids, or a weekly PH full sweep chunked by the caller. */
export function qidBatchQuery(ids: string[]): string {
	if (!ids.every((i) => QID.test(i))) throw new Error('qidBatchQuery: ids must be QIDs');
	// Only asked for chosen ids: the incremental sweep is heavy enough, and it reads films only.
	const series = `UNION { ?film wdt:P31/wdt:P279* wd:Q5398426; wdt:P4983 ?tv } UNION { ?film wdt:P580 ?started }`;
	return `${SELECT} ?tv ?started WHERE { VALUES ?film { ${ids.map((i) => `wd:${i}`).join(' ')} } ${detailBlocks} ${series} }`;
}

const WITH_LINK = ` FILTER(EXISTS { ?film wdt:P345 ?_imdb } || EXISTS { ?_a schema:about ?film; schema:isPartOf <https://en.wikipedia.org/> })`;

/** (b) Filipino films modified after `since`, oldest first, `limit` films per page (the cursor is the last date). */
export function incrementalQuery(
	since: string,
	limit: number,
	country = PH,
	/** Only films with an IMDb id or an English Wikipedia article (skips bare stubs). */
	linked = false
): string {
	if (!ISO_DATETIME.test(since) || !QID.test(country) || !Number.isInteger(limit) || limit < 1)
		throw new Error('incrementalQuery: bad since, country or limit');
	return `${SELECT} WHERE {
  { SELECT ?film WHERE { hint:Query hint:optimizer "None". ?film wdt:P31 wd:Q11424; wdt:P495 wd:${country}; schema:dateModified ?m.
      FILTER(?m > "${since}"^^xsd:dateTime)${linked ? WITH_LINK : ''} } ORDER BY ?m LIMIT ${limit} } ${detailBlocks} }`;
}

// ---- normalisation -------------------------------------------------------------------------------------------------

type Person = { id: string; name: string };
type Prov = { source: 'wikidata'; at: string; value?: number };
export type NormalizedFilm = {
	id: string;
	imdb?: string;
	/** TMDB's television id. Set for a series only: it is what makes the title a show. */
	tmdbTv?: number;
	titles: { original: string | null; en: string | null; tl: string | null; alt: string[] };
	year: number | null;
	releaseDate: string | null;
	runtime: number | null;
	countries: string[];
	languages: string[];
	genres: string[];
	synopsis?: string;
	directors: Person[];
	cast: Person[];
	seriesIds: string[];
	seriesNames: Record<string, string>;
	awards: string[];
	distributors: string[];
	/** Wikipedia editions covering the film (policy evidence, see TierInput.sitelinks). */
	sitelinks?: number;
	/** Latest schema:dateModified seen; the incremental cursor. */
	modified?: string;
	src: Record<string, Prov>;
};

const qid = (iri: string | undefined) => iri?.split('/').pop() ?? '';
const addUnique = (a: string[], v?: string) => void (v && !a.includes(v) && a.push(v));

function addPerson(
	people: Map<string, string>,
	b: Binding,
	idKey: 'director' | 'cast',
	labelKey: string
) {
	const id = qid(b[idKey]?.value);
	if (QID.test(id) && (b[labelKey] || !people.has(id))) people.set(id, b[labelKey]?.value ?? '');
}

const IMDB_RE = /^tt\d{7,10}$/;
const MAX_RUNTIME = 2000;
/** A real calendar date, so Postgres never rejects the whole batch. */
function validDate(d: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
	const t = new Date(`${d}T00:00:00Z`);
	return (
		!Number.isNaN(t.getTime()) &&
		t.toISOString().slice(0, 10) === d &&
		Number(d.slice(0, 4)) >= 1850
	);
}

export function normalizeBindings(
	rows: Binding[],
	at = new Date().toISOString().slice(0, 10)
): NormalizedFilm[] {
	const films = new Map<string, NormalizedFilm>();
	const parts = new Map<string, { directors: Map<string, string>; cast: Map<string, string> }>();
	const started = new Map<string, string>();
	for (const raw of rows) {
		// NUL cannot be stored in Postgres text or jsonb; strip it from every value once, before any field is read.
		const b: Binding = Object.fromEntries(
			Object.entries(raw).map(([k, x]) => [
				k,
				{ ...x, value: String(x.value ?? '').replaceAll('\u0000', '') }
			])
		);
		const id = qid(b.film?.value);
		if (!QID.test(id)) continue;
		let f = films.get(id);
		if (!f) {
			f = {
				id,
				titles: { original: null, en: null, tl: null, alt: [] },
				year: null,
				releaseDate: null,
				runtime: null,
				countries: [],
				languages: [],
				genres: [],
				directors: [],
				cast: [],
				seriesIds: [],
				seriesNames: {},
				awards: [],
				distributors: [],
				src: {}
			};
			films.set(id, f);
			parts.set(id, { directors: new Map(), cast: new Map() });
		}
		const p = parts.get(id)!;
		const v = (k: string) => b[k]?.value;
		// Untrusted upstream text: a malformed value is dropped, never passed to the database.
		const imdb = v('imdb');
		if (imdb && IMDB_RE.test(imdb)) f.imdb ??= imdb;
		f.titles.original ??= v('titleOriginal') ?? null;
		f.titles.en ??= v('labelEn') ?? null;
		f.titles.tl ??= v('labelTl') ?? null;
		addUnique(f.titles.alt, v('alt'));
		f.synopsis ??= v('desc');
		const date = v('date')?.slice(0, 10);
		if (date && validDate(date) && (!f.releaseDate || date < f.releaseDate)) f.releaseDate = date; // earliest release wins
		const rt = Math.round(Number(v('runtime')));
		if (v('runtime') && rt >= 1 && rt <= MAX_RUNTIME && f.runtime == null) f.runtime = rt;
		addUnique(f.countries, v('countryLabel'));
		addUnique(f.languages, v('languageLabel'));
		addUnique(f.genres, v('genreLabel'));
		addUnique(f.awards, v('awardLabel'));
		addUnique(f.distributors, v('distributorLabel'));
		const tv = Number(v('tv'));
		if (Number.isInteger(tv) && tv > 0) f.tmdbTv ??= tv;
		const start = v('started')?.slice(0, 10);
		if (start && validDate(start) && start < (started.get(id) ?? '9999')) started.set(id, start);
		const links = Math.trunc(Number(v('sitelinks')));
		if (v('sitelinks') && links >= 0 && links <= 1000) f.sitelinks = links;
		addPerson(p.directors, b, 'director', 'directorLabel');
		addPerson(p.cast, b, 'cast', 'castLabel');
		const sid = qid(v('series'));
		if (QID.test(sid)) {
			addUnique(f.seriesIds, sid);
			if (v('seriesLabel')) f.seriesNames[sid] = v('seriesLabel')!;
		}
		if (v('modified') && (!f.modified || v('modified') > f.modified)) f.modified = v('modified');
	}
	for (const f of films.values()) {
		const p = parts.get(f.id)!;
		const named = (m: Map<string, string>) =>
			[...m].filter(([, name]) => name).map(([pid, name]) => ({ id: pid, name }));
		f.directors = named(p.directors);
		f.cast = named(p.cast);
		// A series has a first air date (start time) more often than a publication date.
		if (f.tmdbTv) f.releaseDate = started.get(f.id) ?? f.releaseDate;
		f.year = f.releaseDate ? Number(f.releaseDate.slice(0, 4)) : null;
		const has: Record<string, boolean> = {
			imdb: !!f.imdb,
			titles: !!(f.titles.original || f.titles.en || f.titles.tl || f.titles.alt.length),
			year: f.year != null,
			releaseDate: !!f.releaseDate,
			runtime: f.runtime != null,
			countries: !!f.countries.length,
			languages: !!f.languages.length,
			genres: !!f.genres.length,
			synopsis: !!f.synopsis,
			directors: !!f.directors.length,
			cast: !!f.cast.length,
			series: !!f.seriesIds.length,
			awards: !!f.awards.length,
			distributors: !!f.distributors.length
		};
		for (const [k, on] of Object.entries(has)) if (on) f.src[k] = { source: 'wikidata', at };
		// The count itself is policy evidence (enrich/tiers.ts reads it back), so it is stored with its provenance.
		if (f.sitelinks !== undefined) f.src.sitelinks = { source: 'wikidata', at, value: f.sitelinks };
	}
	return [...films.values()];
}

// ---- persistence ---------------------------------------------------------------------------------------------------

const ex = (c: string) => sql.raw(`excluded."${c}"`);
/** New value wins unless it is empty, then the stored one stays (incremental rows can be partial). */
const keep = (col: PgColumn, c: string) => sql`coalesce(${ex(c)}, ${col})`;
const keepArr = (col: PgColumn, c: string) =>
	sql`case when cardinality(${ex(c)}) = 0 then ${col} else ${ex(c)} end`;

/**
 * Single-statement upserts only (neon-http has no transactions). tier, mature and match_status are curated:
 * they are never in the update set; match_status is only promoted from the default 'unmatched'.
 */
export async function upsertFilms(db: Db, items: NormalizedFilm[]): Promise<void> {
	const withTitle = items.filter(
		(f) => f.titles.original ?? f.titles.en ?? f.titles.tl ?? f.titles.alt[0]
	);
	if (!withTitle.length) return;
	// imdb_id is unique: keep it only for the first film in the batch that claims it, and never take one already
	// owned by another film (that is an identity question for match_review, not a reason to fail the batch).
	const claimed = withTitle.map((f) => f.imdb).filter((x): x is string => !!x);
	const owners = claimed.length
		? await db
				.select({ id: s.films.id, imdb: s.films.imdbId })
				.from(s.films)
				.where(inArray(s.films.imdbId, claimed))
		: [];
	const ownerOf = new Map(owners.map((o) => [o.imdb, o.id]));
	// Review records are authoritative for a contested id, whatever their decision:
	//   pending  -> withheld from everyone who does not already own it;
	//   rejected -> withheld from every film named in the record;
	//   accepted -> only the film the reviewer chose (film_id) may take it; no film_id means nobody.
	type Review = {
		id: number;
		decision: string;
		filmId: string | null;
		imdb: string;
		ids: string[];
	};
	const reviews: Review[] = (
		claimed.length
			? await db
					.select({
						id: s.matchReview.id,
						decision: s.matchReview.decision,
						filmId: s.matchReview.filmId,
						candidate: s.matchReview.candidate
					})
					.from(s.matchReview)
					.where(inArray(sql`${s.matchReview.candidate}->>'imdb'`, claimed))
			: []
	).map((r) => {
		const c = r.candidate as { imdb?: string; ids?: string[] };
		return {
			id: r.id,
			decision: r.decision,
			filmId: r.filmId,
			imdb: c.imdb ?? '',
			ids: c.ids ?? []
		};
	});
	const claimants = new Map<string, Set<string>>();
	for (const f of withTitle)
		if (f.imdb) claimants.set(f.imdb, (claimants.get(f.imdb) ?? new Set()).add(f.id));
	const contests: Array<{ imdb: string; ids: string[] }> = [];
	const widen = new Map<number, Set<string>>(); // pending reviews that must learn about a new claimant
	for (const f of withTitle) {
		if (!f.imdb) continue;
		const owner = ownerOf.get(f.imdb);
		if (owner === f.id) continue; // the stored owner keeps its id
		const rows = reviews.filter((r) => r.imdb === f.imdb);
		const accepted = rows.find((r) => r.decision === 'accepted');
		const ids = new Set(claimants.get(f.imdb));
		if (owner) ids.add(owner);
		let withhold: boolean;
		const pending = rows.find((r) => r.decision === 'pending');
		const rejectedNamesIt = rows.some((r) => r.decision === 'rejected' && r.ids.includes(f.id));
		// Ownership never moves on its own: even a film a reviewer chose waits while another film still holds the id.
		if (accepted) withhold = accepted.filmId !== f.id || (!!owner && owner !== f.id);
		else if (pending || rejectedNamesIt) {
			withhold = true;
			if (pending && !pending.ids.includes(f.id))
				widen.set(pending.id, (widen.get(pending.id) ?? new Set(pending.ids)).add(f.id));
		} else {
			// Nobody wins by being first, and an id a reviewer already rejected is never handed to a newcomer unseen.
			const rejected = rows.filter((r) => r.decision === 'rejected');
			for (const r of rejected) for (const x of r.ids) ids.add(x);
			withhold = ids.size >= 2 || rejected.length > 0;
			if (withhold && !contests.some((c) => c.imdb === f.imdb))
				contests.push({ imdb: f.imdb, ids: [...ids].sort() });
		}
		if (withhold) {
			f.imdb = undefined;
			delete f.src.imdb;
		}
	}
	for (const [id, ids] of widen)
		await db
			.update(s.matchReview)
			.set({
				candidate: sql`jsonb_set(${s.matchReview.candidate}, '{ids}', ${JSON.stringify([...ids].sort())}::jsonb)`
			})
			.where(eq(s.matchReview.id, id));
	if (contests.length)
		await db.insert(s.matchReview).values(
			contests.map((c) => ({
				candidate: { imdb: c.imdb, ids: c.ids },
				signals: { reason: 'imdb_id claimed by more than one film' }
			}))
		);
	const filmRows = [...new Map(withTitle.map((f) => [f.id, f])).values()].map((f) => ({
		id: f.id,
		kind: f.tmdbTv ? ('show' as const) : ('film' as const),
		tmdbTvId: f.tmdbTv ?? null,
		imdbId: f.imdb ?? null,
		titleOriginal: f.titles.original ?? f.titles.en ?? f.titles.tl ?? f.titles.alt[0],
		titleEn: f.titles.en,
		titleTl: f.titles.tl,
		altTitles: f.titles.alt,
		searchText: norm(
			[f.titles.original, f.titles.en, f.titles.tl, ...f.titles.alt].filter(Boolean).join(' ')
		),
		year: f.year,
		releaseDate: f.releaseDate,
		runtime: f.runtime,
		countries: f.countries,
		languages: f.languages,
		genres: f.genres,
		synopsis: f.synopsis ?? null,
		matchStatus: 'verified' as const,
		src: f.src
	}));
	const t = s.films;
	await db
		.insert(t)
		.values(filmRows)
		.onConflictDoUpdate({
			target: t.id,
			set: {
				imdbId: keep(t.imdbId, 'imdb_id'),
				tmdbTvId: keep(t.tmdbTvId, 'tmdb_tv_id'),
				titleOriginal: ex('title_original'),
				titleEn: keep(t.titleEn, 'title_en'),
				titleTl: keep(t.titleTl, 'title_tl'),
				altTitles: keepArr(t.altTitles, 'alt_titles'),
				searchText: ex('search_text'),
				year: keep(t.year, 'year'),
				releaseDate: keep(t.releaseDate, 'release_date'),
				runtime: keep(t.runtime, 'runtime'),
				countries: keepArr(t.countries, 'countries'),
				languages: keepArr(t.languages, 'languages'),
				genres: keepArr(t.genres, 'genres'),
				synopsis: keep(t.synopsis, 'synopsis'),
				matchStatus: sql`case when ${t.matchStatus} = 'unmatched' then excluded."match_status" else ${t.matchStatus} end`,
				src: sql`${t.src} || excluded."src"`,
				updatedAt: sql`now()`
			}
		});

	const people = new Map<string, string>();
	const credits = new Map<string, typeof s.credits.$inferInsert>();
	const seriesNames = new Map<string, string>();
	const members = new Map<string, typeof s.seriesMembers.$inferInsert>();
	for (const f of withTitle) {
		for (const [role, list] of [
			['director', f.directors],
			['cast', f.cast]
		] as const)
			list.forEach((p, i) => {
				people.set(p.id, p.name);
				credits.set(`${f.id}|${p.id}|${role}`, { filmId: f.id, personId: p.id, role, billing: i });
			});
		for (const sid of f.seriesIds) {
			seriesNames.set(sid, f.seriesNames[sid] ?? sid);
			members.set(`${sid}|${f.id}`, { seriesId: sid, filmId: f.id });
		}
	}
	if (people.size)
		await db
			.insert(s.people)
			.values(
				[...people].map(([id, name]) => ({
					id,
					name,
					searchText: norm(name),
					src: { name: { source: 'wikidata' } }
				}))
			)
			.onConflictDoUpdate({
				target: s.people.id,
				set: { name: ex('name'), searchText: ex('search_text') }
			});
	if (credits.size)
		await db
			.insert(s.credits)
			.values([...credits.values()])
			.onConflictDoUpdate({
				target: [s.credits.filmId, s.credits.personId, s.credits.role],
				set: { billing: ex('billing') }
			});
	if (seriesNames.size)
		await db
			.insert(s.series)
			.values([...seriesNames].map(([id, name]) => ({ id, name })))
			.onConflictDoUpdate({ target: s.series.id, set: { name: ex('name') } });
	// Members keep any curated ordinal/verified/source_url: an existing row is left alone.
	if (members.size)
		await db
			.insert(s.seriesMembers)
			.values([...members.values()])
			.onConflictDoNothing();
}

// ---- resumable runner ----------------------------------------------------------------------------------------------

export type IngestOptions = Omit<SparqlOptions, 'endpoint'> & {
	db: Db;
	job: string;
	batchSize: number;
	/** Stop after this many batches, leaving the run resumable (used by the nightly time box and by tests). */
	maxBatches?: number;
	/** QID-batch mode when given; otherwise incremental from `since`. */
	ids?: string[];
	since?: string;
	/** Incremental mode only: restrict to films with an IMDb id or an English Wikipedia article. */
	linked?: boolean;
	/** Do not store films whose own genre labels are adult (erotic, pornographic ...): bulk sweeps never need them. */
	skipAdultGenres?: boolean;
};
type Cursor = { offset: number } | { since: string };

/** SQLSTATE of a failed statement (drizzle wraps the driver error in `cause`). */
const sqlState = (e: unknown): string | undefined => {
	const x = e as { code?: unknown; cause?: { code?: unknown } };
	const c = x?.cause?.code ?? x?.code;
	return typeof c === 'string' ? c : undefined;
};
/** Class 22 (data exception) and 23 (integrity constraint violation) are about the record, not the connection. */
const isDataError = (e: unknown) => /^2[23]/.test(sqlState(e) ?? '');

export async function runIngest(
	o: IngestOptions
): Promise<{ done: boolean; batches: number; films: number }> {
	const { db, job, batchSize } = o;
	const [last] = await db
		.select()
		.from(s.jobRuns)
		.where(eq(s.jobRuns.job, job))
		.orderBy(desc(s.jobRuns.id))
		.limit(1);
	// Resume the latest run of this job unless it finished. One run per job at a time (the Action serialises them).
	const resume = last && last.status !== 'succeeded' ? last : null;
	let cursor: Cursor =
		(resume?.cursor as Cursor | null) ??
		(o.ids ? { offset: 0 } : { since: o.since ?? '1970-01-01T00:00:00Z' });
	const prev = (resume?.stats as { batches?: number; films?: number } | null) ?? {};
	/** Films left out on purpose or rejected, for the batch report. Carried over a resumed run. */
	const skipped: { id: string; title: string; reason: string }[] =
		(resume?.stats as { skipped?: typeof skipped } | null)?.skipped ?? [];
	let runId: number;
	if (resume) {
		runId = resume.id;
		await db
			.update(s.jobRuns)
			.set({ status: 'running', finishedAt: null })
			.where(eq(s.jobRuns.id, runId));
	} else {
		[{ id: runId }] = await db
			.insert(s.jobRuns)
			.values({ job, cursor, status: 'running' })
			.returning({ id: s.jobRuns.id });
	}
	let quarantinedTotal = (prev as { quarantined?: number }).quarantined ?? 0;
	let batches = prev.batches ?? 0;
	let films = prev.films ?? 0;
	let ran = 0;
	let done = false;
	const save = (patch: Partial<typeof s.jobRuns.$inferInsert>) =>
		db.update(s.jobRuns).set(patch).where(eq(s.jobRuns.id, runId));
	try {
		while (!done && !(o.maxBatches != null && ran >= o.maxBatches)) {
			let rows: Binding[];
			let pageSize = batchSize;
			if ('offset' in cursor) {
				const slice = (o.ids ?? []).slice(cursor.offset, cursor.offset + batchSize);
				rows = slice.length ? await runSparql(qidBatchQuery(slice), o) : [];
				done = cursor.offset + batchSize >= (o.ids?.length ?? 0);
				cursor = { offset: cursor.offset + slice.length };
			} else {
				// WDQS answers HTTP 500 when a page is too heavy for its 60 s limit: retry the same page at half size.
				for (;;) {
					try {
						rows = await runSparql(incrementalQuery(cursor.since, pageSize, PH, o.linked), o);
						break;
					} catch (e) {
						if (pageSize < 2 || !/HTTP 500/.test(String(e))) throw e;
						pageSize = Math.floor(pageSize / 2);
					}
				}
			}
			const found = normalizeBindings(rows, new Date(o.now()).toISOString().slice(0, 10)).filter(
				(f) => {
					const { genres, sitelinks } = f;
					if (!o.skipAdultGenres || !isAdult({ cert: null, genres, sitelinks })) return true;
					skipped.push({ id: f.id, title: '', reason: 'adult' });
					return false;
				}
			);
			let quarantined = 0;
			try {
				await upsertFilms(db, found);
			} catch (batchErr) {
				// A data error in one record must not block the job: retry film by film and quarantine only films the
				// database rejects as bad data (SQLSTATE class 22 or 23). Anything else (connection, auth, quota) is
				// not the record's fault, so it rethrows and the cursor does not advance.
				if (!isDataError(batchErr)) throw batchErr;
				for (const f of found) {
					try {
						await upsertFilms(db, [f]);
					} catch (e) {
						if (!isDataError(e)) throw e;
						quarantined++;
						skipped.push({ id: f.id, title: '', reason: 'the database rejected the record' });
						await db.insert(s.matchReview).values({
							candidate: { id: f.id }, // id only: the failing content may be the reason it failed
							signals: { reason: 'ingest write failed', sqlstate: sqlState(e) }
						});
					}
				}
				// Every film rejected means the fault is systematic, not a poison record.
				if (found.length && quarantined === found.length) throw batchErr;
			}
			if ('since' in cursor) {
				const newest = found
					.map((f) => f.modified ?? '')
					.sort()
					.pop();
				// Short page or no progress means we have caught up. shortcut: films sharing one timestamp at a page edge can be skipped; a weekly full sweep covers them.
				done = found.length < pageSize || !newest || newest <= cursor.since;
				if (newest && newest > cursor.since) cursor = { since: newest };
			}
			batches++;
			ran++;
			films += found.length - quarantined;
			quarantinedTotal += quarantined;
			await save({ cursor, stats: { batches, films, quarantined: quarantinedTotal, skipped } });
		}
		if (done) await save({ status: 'succeeded', finishedAt: new Date(o.now()) });
		return { done, batches, films };
	} catch (e) {
		await save({
			status: 'failed',
			finishedAt: new Date(o.now()),
			stats: { batches, films, skipped, error: String(e) }
		});
		throw e;
	}
}
