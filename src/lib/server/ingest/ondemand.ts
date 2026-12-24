// On-demand film identification (Wikidata, CC0). When a viewer names a film the catalog does not hold, find it on
// Wikidata, import it with the same ingest, evidence and tier rules as every other film, and let the answer use it.
// Quota-aware: a daily cap for the whole site and one per viewer, a one-day memory of misses, serial requests with
// the contact User-Agent, and a deadline so a slow upstream can never hold a serverless request open.
import { createHash } from 'node:crypto';
import type { UsageStore } from '../ai/budget';
import { and, inArray, sql } from 'drizzle-orm';
import { films as filmsTable } from '../db/schema';
import type { Db } from '../db/types';
import { assignTiers } from '../enrich/tiers';
import { isAdult } from '../policy/tier';
import { evidenceQuery, parseEvidence, saveEvidence } from './evidence';
import { errorLabel } from '../security';
import { norm } from './match';
import {
	normalizeBindings,
	qidBatchQuery,
	runSparql,
	upsertFilms,
	type SparqlOptions
} from './wikidata';

export const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';
const QID = /^Q\d+$/;
const FILM_CLASS = 'Q11424';

export type Net = Omit<SparqlOptions, 'endpoint'>;

/** Even spacing on the same limiter the SPARQL calls use, so API and query calls together stay under the cap. */
async function pace(o: Net): Promise<void> {
	const limiter = o.limiter ?? { next: 0 };
	const gap = 60_000 / (o.maxPerMinute ?? 150);
	const start = Math.max(o.now(), limiter.next);
	if (start > o.now()) await o.sleep(start - o.now());
	limiter.next = start + gap;
}

async function api(params: Record<string, string>, o: Net): Promise<unknown> {
	await pace(o);
	const url = `${WIKIDATA_API}?${new URLSearchParams({ format: 'json', ...params })}`;
	const res = await o.fetch(url, {
		headers: { 'User-Agent': o.userAgent, Accept: 'application/json' },
		signal: AbortSignal.timeout(6_000)
	});
	if (!res.ok) throw new Error(`Wikidata API HTTP ${res.status}`);
	return res.json();
}

const MAX_TITLE = 80;
const isQid = (x: unknown): x is string => typeof x === 'string' && QID.test(x);

/** Entity ids whose label or alias starts with the words typed, in English then Tagalog. */
async function bySearch(title: string, o: Net): Promise<string[]> {
	const found: string[] = [];
	for (const language of ['en', 'tl']) {
		const j = (await api(
			{
				action: 'wbsearchentities',
				search: title,
				language,
				uselang: language,
				type: 'item',
				limit: '8'
			},
			o
		)) as { search?: Array<{ id?: unknown }> };
		found.push(...(j.search ?? []).map((r) => r.id).filter(isQid));
		if (found.length) break; // Tagalog only when English found nothing: one call fewer for the common case
	}
	return found;
}

/**
 * Misspelled titles: Wikidata's full-text search accepts a fuzzy marker on one word at a time while the others are
 * exact, so each word of three letters or more gets its turn. It only ever returns items that are films.
 */
async function byFuzzy(title: string, o: Net): Promise<string[]> {
	const words = title.split(/\s+/).filter(Boolean).slice(0, 5);
	for (let i = 0; i < words.length; i++) {
		if (words[i].replace(/\W/g, '').length < 3) continue;
		const query = `haswbstatement:P31=${FILM_CLASS} ${words.map((w, k) => (k === i ? `${w}~` : w)).join(' ')}`;
		const j = (await api(
			{ action: 'query', list: 'search', srsearch: query, srlimit: '5', srprop: '' },
			o
		)) as { query?: { search?: Array<{ title?: unknown }> } };
		const ids = (j.query?.search ?? []).map((r) => r.title).filter(isQid);
		if (ids.length) return ids;
	}
	return [];
}

/** Candidate film ids for a title, best-known first. At most five, each a Wikidata item that is a film. */
export async function findFilmIds(rawTitle: string, o: Net): Promise<string[]> {
	const title = rawTitle.replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE);
	if (norm(title).length < 3) return [];
	let ids = [...new Set(await bySearch(title, o))];
	if (!ids.length) ids = [...new Set(await byFuzzy(title, o))];
	if (!ids.length) return [];
	// Search also returns books, people and places with the same name: keep films, most documented first.
	const rows = await runSparql(
		`SELECT ?film ?links WHERE { VALUES ?film { ${ids
			.slice(0, 12)
			.map((i) => `wd:${i}`)
			.join(' ')} }
		  ?film wdt:P31/wdt:P279* wd:${FILM_CLASS}. OPTIONAL { ?film wikibase:sitelinks ?links } }`,
		o
	);
	return rows
		.map((r) => ({ id: r.film.value.split('/').pop() ?? '', links: Number(r.links?.value ?? 0) }))
		.filter((r) => isQid(r.id))
		.sort((a, b) => b.links - a.links || (a.id < b.id ? -1 : 1))
		.slice(0, 5)
		.map((r) => r.id);
}

/** Import films by id through the normal ingest, evidence and tier rules. Returns the ids now in the catalog. */
export async function importFilms(
	db: Db,
	ids: string[],
	o: Net & { deadline?: number }
): Promise<string[]> {
	const todo = ids.filter(isQid).slice(0, 3);
	if (!todo.length) return [];
	// Adult-labelled films are never stored, and nothing is stored before its evidence is in hand: a lookup that cannot
	// finish inside the time box imports nothing, so no film ever sits in the catalog unclassified.
	const films = normalizeBindings(await runSparql(qidBatchQuery(todo), o)).filter(
		(f) => !isAdult({ cert: null, genres: f.genres })
	);
	const got = films.map((f) => f.id);
	if (!got.length) return [];
	if (o.deadline !== undefined && o.now() >= o.deadline) return [];
	const evidence = parseEvidence(await runSparql(evidenceQuery(got), o), got);
	const existing = new Set(
		(
			await db.select({ id: filmsTable.id }).from(filmsTable).where(inArray(filmsTable.id, got))
		).map((r) => r.id)
	);
	// Known before any write, so a failure at any later step (even the read after the upsert) still cleans up.
	const added = got.filter((id) => !existing.has(id));
	try {
		await upsertFilms(db, films);
		// upsertFilms may set a record aside (an id held by another film, a row the database rejects): only films that are
		// really stored get evidence and a tier, and only those are returned.
		const stored = new Set(
			(
				await db.select({ id: filmsTable.id }).from(filmsTable).where(inArray(filmsTable.id, got))
			).map((r) => r.id)
		);
		const kept = got.filter((id) => stored.has(id));
		if (!kept.length) return [];
		await saveEvidence(
			db,
			new Map([...evidence].filter(([id]) => stored.has(id))),
			new Date(o.now())
		);
		await assignTiers(db, { now: () => new Date(o.now()), only: kept });
		return kept;
	} catch (e) {
		// Fail closed: a film this call added but could not classify must not stay reachable (new films default to tier B,
		// which search shows). Only rows no viewer has saved or watched are removed (library rows cascade). A concurrent import
		// of the same film that loses its row here is harmless: the next lookup imports it again.
		if (added.length)
			await db
				.delete(filmsTable)
				.where(
					and(
						inArray(filmsTable.id, added),
						sql`not exists (select 1 from library l where l.film_id = ${filmsTable.id})`,
						sql`not exists (select 1 from watch_events w where w.film_id = ${filmsTable.id})`
					)
				)
				.catch((err: unknown) => console.error('on-demand cleanup failed', errorLabel(err)));
		throw e;
	}
}

// ---- quota ---------------------------------------------------------------------------------------------------------

export interface LookupLimits {
	/** Imports per day for the whole site. Each costs about four small Wikidata calls. */
	siteLookupsPerDay: number;
	userLookupsPerDay: number;
	ipLookupsPerDay: number;
}
export const DEFAULT_LOOKUP_LIMITS: LookupLimits = {
	siteLookupsPerDay: 60,
	userLookupsPerDay: 10,
	ipLookupsPerDay: 4
};

export type LookupResult =
	| { status: 'imported'; ids: string[] }
	| { status: 'miss' }
	| {
			status: 'denied';
			reason: 'site_limit' | 'user_limit' | 'ip_limit' | 'recent_miss' | 'disabled';
	  }
	| { status: 'error' };

const missKey = (title: string) =>
	`lookup_miss:${createHash('sha256').update(norm(title)).digest('hex').slice(0, 24)}`;

export interface ResolverDeps {
	db: Db;
	store: UsageStore;
	limits?: LookupLimits;
	net: Net;
	now: () => Date;
	/** Hard stop for optional work, in epoch ms. Default: 7 s after the call starts. */
	budgetMs?: number;
	enabled?: boolean;
}

/** `who` is the signed-in user id or the hashed IP; the caps are counted per day, UTC. */
export function createResolver(d: ResolverDeps) {
	const limits = d.limits ?? DEFAULT_LOOKUP_LIMITS;
	return async function lookup(
		title: string,
		who: { userId?: string; ipHash: string }
	): Promise<LookupResult> {
		if (d.enabled === false) return { status: 'denied', reason: 'disabled' };
		const day = d.now().toISOString().slice(0, 10);
		const t = title.replace(/\s+/g, ' ').trim();
		try {
			// Known miss today: no call to anyone.
			if ((await d.store.get(missKey(t), day)) > 0)
				return { status: 'denied', reason: 'recent_miss' };
			const who1 = who.userId
				? {
						scope: `lookup:user:${who.userId}`,
						cap: limits.userLookupsPerDay,
						reason: 'user_limit' as const
					}
				: {
						scope: `lookup:ip:${who.ipHash}`,
						cap: limits.ipLookupsPerDay,
						reason: 'ip_limit' as const
					};
			// Increment first (atomic, returns the new count): two requests at the cap cannot both pass.
			if ((await d.store.increment(who1.scope, day, 1)) > who1.cap)
				return { status: 'denied', reason: who1.reason };
			if ((await d.store.increment('lookup:site', day, 1)) > limits.siteLookupsPerDay)
				return { status: 'denied', reason: 'site_limit' };
		} catch {
			return { status: 'error' };
		}
		const budget = d.budgetMs ?? 7_000;
		const deadline = d.net.now() + budget; // one clock for the time box: the one the calls use
		const hard = deadline + 3_000;
		// Every Wikidata call is bounded: none starts after the hard stop, none runs longer than what is left of it, and a
		// failed call is retried at most once (the ingest default of four retries with backoff would outlive the request).
		const net: Net = {
			...d.net,
			retries: 1,
			// A retry's wait counts against the time box too.
			sleep: (ms) =>
				ms >= hard - d.net.now() ? Promise.reject(new Error('lookup time box')) : d.net.sleep(ms),
			fetch: (url, init) => {
				const left = hard - d.net.now();
				if (left <= 0) return Promise.reject(new Error('lookup time box'));
				return d.net.fetch(url, { ...init, signal: AbortSignal.timeout(Math.min(left, 5_000)) });
			}
		};
		try {
			const ids = await findFilmIds(t, net);
			const got = ids.length ? await importFilms(d.db, ids, { ...net, deadline }) : [];
			if (!got.length) {
				await d.store.increment(missKey(t), day, 1).catch(() => undefined);
				return { status: 'miss' };
			}
			return { status: 'imported', ids: got };
		} catch {
			return { status: 'error' };
		}
	};
}
export type Resolver = ReturnType<typeof createResolver>;
