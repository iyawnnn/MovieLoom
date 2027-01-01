// Tier evidence from Wikidata (docs/TIERS.md). Existing films only, looked up by QID in small VALUES batches.
// Everything with side effects is injected, like wikidata.ts. Untrusted upstream text is validated before it is stored.
import { and, asc, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import * as s from '../db/schema';
import type { Db } from '../db/types';
import { isAdultCert } from '../policy/tier';
import { runSparql, type Binding, type SparqlOptions } from './wikidata';

export type Ref = { id: string; label: string };
export type Evidence = {
	awards: Ref[];
	nominations: Ref[];
	distributors: Ref[];
	producers: Ref[];
	ratings: Ref[];
	adultClasses: Ref[];
};
export const emptyEvidence = (): Evidence => ({
	awards: [],
	nominations: [],
	distributors: [],
	producers: [],
	ratings: [],
	adultClasses: []
});

const QID = /^Q\d+$/;
const MAX_PER_KIND = 40;
const HARD_CAP = 400;
const MAX_LABEL = 120;

/** Roots of the adult classes. Any genre or instance-of that is (a subclass of) one of these is an adult signal. */
export const ADULT_ROOTS = [
	'Q291', // pornography
	'Q185529', // pornographic film
	'Q599558', // erotic film
	'Q1194365', // pink film
	'Q1777448', // hardcore pornography
	'Q2000136', // softcore pornography
	'Q2275499', // sex film
	'Q2292320', // sexploitation film
	'Q2439025', // erotic thriller
	'Q2991560', // sex comedy
	'Q116456830' // erotic drama film
];

/** The roots that are explicit whatever label an editor gives them. */
const EXPLICIT_ROOTS = new Set(['Q291', 'Q185529', 'Q1194365', 'Q1777448', 'Q2000136', 'Q2275499']);

const KIND_KEY = {
	award: 'awards',
	nomination: 'nominations',
	distributor: 'distributors',
	producer: 'producers',
	rating: 'ratings',
	adult: 'adultClasses'
} as const satisfies Record<string, keyof Evidence>;

/** One UNION branch per fact keeps multi-valued fields from multiplying rows. <= 100 ids keeps WDQS well under its 60 s limit. */
export function evidenceQuery(ids: string[]): string {
	if (!ids.length || ids.length > 100 || !ids.every((i) => QID.test(i)))
		throw new Error('evidenceQuery: 1 to 100 QIDs required');
	const roots = ADULT_ROOTS.map((r) => `wd:${r}`).join(' ');
	return `SELECT ?film ?kind ?v ?vLabel WHERE {
  VALUES ?film { ${ids.map((i) => `wd:${i}`).join(' ')} }
  { ?film wdt:P166 ?v. BIND("award" AS ?kind) }
  UNION { ?film wdt:P1411 ?v. BIND("nomination" AS ?kind) }
  UNION { ?film wdt:P750 ?v. BIND("distributor" AS ?kind) }
  UNION { ?film wdt:P272 ?v. BIND("producer" AS ?kind) }
  UNION { ?film wdt:P1657 ?v. BIND("rating" AS ?kind) }
  UNION { ?film wdt:P136|wdt:P31 ?v. ?v wdt:P279* ?root. VALUES ?root { ${roots} } BIND("adult" AS ?kind) }
  OPTIONAL { ?v rdfs:label ?vLabel FILTER(lang(?vLabel) = "en") }
}`;
}

/** Every requested id gets an entry (possibly empty): "looked up, nothing found" is different from "never looked up". */
export function parseEvidence(rows: Binding[], ids: string[]): Map<string, Evidence> {
	const out = new Map(ids.map((id) => [id, emptyEvidence()]));
	for (const b of rows) {
		const film = b.film?.value?.split('/').pop() ?? '';
		const kind = b.kind?.value as keyof typeof KIND_KEY | undefined;
		const id = b.v?.value?.split('/').pop() ?? '';
		const ev = out.get(film);
		if (!ev || !kind || !(kind in KIND_KEY) || !QID.test(id)) continue; // unknown film, kind or value: dropped
		const list = ev[KIND_KEY[kind]];
		if (list.some((r) => r.id === id)) continue;
		// Postgres jsonb cannot hold NUL; labels are display text only.
		const label = (b.vLabel?.value ?? '').replaceAll('\u0000', '').trim().slice(0, MAX_LABEL);
		// The size cap must never push out an adult signal (it would let the film reach A): those are kept up to a hard ceiling.
		const adult = isAdultEntry(KIND_KEY[kind], label);
		if (list.length >= (adult ? HARD_CAP : MAX_PER_KIND)) continue;
		list.push({ id, label });
	}
	return out;
}

// ---- reading stored evidence (jsonb is untrusted: the table can be edited by hand) -------------------------------------

function refs(v: unknown): Ref[] | null {
	if (!Array.isArray(v)) return null;
	const out: Ref[] = [];
	for (const r of v) {
		const x = r as { id?: unknown; label?: unknown } | null;
		if (typeof x?.id !== 'string' || !QID.test(x.id) || typeof x.label !== 'string') return null;
		out.push({ id: x.id, label: x.label });
	}
	return out;
}

/** Garbage in any list makes the whole row unusable (null): it then promotes nothing, and we never guess around it. */
export function readEvidence(row: Record<keyof Evidence, unknown>): Evidence | null {
	const ev = emptyEvidence();
	for (const k of Object.keys(ev) as (keyof Evidence)[]) {
		const list = refs(row[k]);
		if (!list) return null;
		ev[k] = list;
	}
	return ev;
}

// ---- adult signals and positive evidence ---------------------------------------------------------------------------------

/**
 * Words in an award, company or rating label that mark the adult industry. Deliberately broad: a false positive only keeps a
 * film in B or C, a false negative could show it to a family. Brand names are kept to the one the data showed (docs/TIERS.md).
 */
const ADULT_LABEL =
	/\bsex|porn|erotic|xxx|\bx[- ]?rated|\bavn\b|xrco|xbiz|hardcore|softcore|adult (film|video|movie|entertainment|industry|content)|hot d.?or|\bfany\b|nightmoves|pink (film|eiga|grand)|bomba|vivamax|\bvmx\b|nc-?17|\br-?18\b|18\+|rated x/i;

export const isAdultLabel = (label: string) => ADULT_LABEL.test(label);

/** One predicate for "this stored entry is an adult signal", used by the cap, by stickiness and by adultSignals. */
export function isAdultEntry(kind: keyof Evidence, label: string): boolean {
	return (
		kind === 'adultClasses' || isAdultLabel(label) || (kind === 'ratings' && isAdultCert(label))
	);
}

/** Genre labels Wikidata also gives mainstream films. Any other adult class, or one without a label, is explicit. */
const isHintClass = ({ id, label }: Ref) =>
	!EXPLICIT_ROOTS.has(id) &&
	/erotic|sex comedy|sexploitation|bdsm/i.test(label) &&
	!/porn|softcore|hardcore/i.test(label);
const classes = (ev: Evidence, hint: boolean) =>
	ev.adultClasses
		.filter((c) => isHintClass(c) === hint)
		.map((c) => `class:${c.id} ${c.label}`.trim());

/** Loose labels and adult ratings: they hide a film only while it is little known (policy/tier.ts, isAdult). */
export const adultHints = (ev: Evidence): string[] => [
	...classes(ev, true),
	...ev.ratings
		.filter((r) => isAdultEntry('ratings', r.label))
		.map((r) => `ratings:${r.id} ${r.label}`)
];

/** Reasons a film must never be tier A. Empty means no adult signal was seen, not that the film is safe. */
export function adultSignals(ev: Evidence): string[] {
	const out = classes(ev, false);
	for (const k of ['awards', 'nominations', 'distributors', 'producers'] as const)
		for (const r of ev[k]) if (isAdultEntry(k, r.label)) out.push(`${k}:${r.id} ${r.label}`.trim());
	return out;
}

/** Awards and nominations whose label we could read and that are not adult-industry ones. Unlabelled ones cannot be vetted. */
export function awardCount(ev: Evidence): number {
	return [...ev.awards, ...ev.nominations].filter((r) => r.label && !isAdultLabel(r.label)).length;
}

/**
 * Companies (P750 distributor, P272 producer) that we can vouch for from our own data, not from a typed list:
 * a company qualifies when at least `minVouched` of its films are vouched by something else (canon, an award or nomination,
 * an allowed rating), at least `minShare` of all its films in the catalog are vouched, and none of its films shows an
 * adult signal. The input is only non-company evidence, so the result cannot feed itself.
 */
export function deriveMainstream(
	films: Array<{ vouched: boolean; adult: boolean; companies: Ref[] }>,
	o: { minVouched?: number; minShare?: number } = {}
): Set<string> {
	const { minVouched = 4, minShare = 0.5 } = o;
	const by = new Map<string, { n: number; vouched: number; adult: number }>();
	for (const f of films)
		// An unlabelled company cannot be checked against the adult words, so it never qualifies.
		for (const id of new Set(f.companies.filter((c) => c.label).map((c) => c.id))) {
			const e = by.get(id) ?? { n: 0, vouched: 0, adult: 0 };
			e.n++;
			if (f.vouched) e.vouched++;
			if (f.adult) e.adult++;
			by.set(id, e);
		}
	return new Set(
		[...by]
			.filter(([, e]) => e.adult === 0 && e.vouched >= minVouched && e.vouched / e.n >= minShare)
			.map(([id]) => id)
	);
}

// ---- persistence and runner -----------------------------------------------------------------------------------------------

export type FetchOptions = Omit<SparqlOptions, 'endpoint'> & {
	db: Db;
	/** At most 100 (one VALUES list per query). */
	batchSize: number;
	/** Hard ceiling on SPARQL queries in this run (a halved retry counts too). */
	maxQueries: number;
	/** Look at films whose evidence is older than this many days again; default: only films never looked up. */
	staleDays?: number;
};

/**
 * Adult signals are sticky: a later refresh (a partial or odd Wikidata answer, a vandalised edit reverted) can add
 * them but never remove them. Only a person clearing the row can.
 */
export function keepAdult(prev: Evidence | null, next: Evidence): Evidence {
	if (!prev) return next;
	const out = { ...next };
	for (const k of Object.keys(out) as (keyof Evidence)[]) {
		const list = [...out[k]];
		for (const r of prev[k].filter((x) => isAdultEntry(k, x.label))) {
			const at = list.findIndex((x) => x.id === r.id);
			if (at < 0) list.push(r);
			// Same id under a milder label: the adult one stays.
			else if (
				!isAdultEntry(k, list[at].label) ||
				(k === 'adultClasses' && isHintClass(list[at]) && !isHintClass(r))
			)
				list[at] = r;
		}
		out[k] = list;
	}
	return out;
}

export async function saveEvidence(db: Db, map: Map<string, Evidence>, at: Date) {
	if (!map.size) return;
	const old = await db
		.select()
		.from(s.filmEvidence)
		.where(inArray(s.filmEvidence.filmId, [...map.keys()]));
	for (const r of old) {
		const prev = readEvidence(r);
		const next = map.get(r.filmId);
		if (prev && next) map.set(r.filmId, keepAdult(prev, next));
	}
	const ex = (c: string) => sql.raw(`excluded."${c}"`);
	await db
		.insert(s.filmEvidence)
		.values([...map].map(([filmId, e]) => ({ filmId, ...e, fetchedAt: at })))
		.onConflictDoUpdate({
			target: s.filmEvidence.filmId,
			set: {
				awards: ex('awards'),
				nominations: ex('nominations'),
				distributors: ex('distributors'),
				producers: ex('producers'),
				ratings: ex('ratings'),
				adultClasses: ex('adult_classes'),
				fetchedAt: ex('fetched_at')
			}
		});
}

export async function fetchEvidence(
	o: FetchOptions
): Promise<{ queries: number; films: number; remaining: number; withAdultSignal: number }> {
	const { db } = o;
	const stale = o.staleDays != null ? new Date(o.now() - o.staleDays * 86_400_000) : null;
	const todo = (
		await db
			.select({ id: s.films.id })
			.from(s.films)
			.leftJoin(s.filmEvidence, eq(s.filmEvidence.filmId, s.films.id))
			.where(
				and(
					sql`${s.films.id} ~ '^Q[0-9]+$'`,
					stale
						? or(isNull(s.filmEvidence.filmId), lt(s.filmEvidence.fetchedAt, stale))
						: isNull(s.filmEvidence.filmId)
				)
			)
			.orderBy(asc(s.films.id))
	).map((r) => r.id);
	let queries = 0;
	let films = 0;
	let withAdultSignal = 0;
	let i = 0;
	let size = Math.min(100, Math.max(1, o.batchSize));
	while (i < todo.length && queries < o.maxQueries) {
		const ids = todo.slice(i, i + size);
		let rows: Binding[];
		queries++;
		try {
			rows = await runSparql(evidenceQuery(ids), o);
		} catch (e) {
			// WDQS answers HTTP 500 when a batch is too heavy for its 60 s limit: same ids again at half size.
			if (size < 2 || !/HTTP 500/.test(String(e))) throw e;
			size = Math.floor(size / 2);
			continue;
		}
		const map = parseEvidence(rows, ids);
		await saveEvidence(db, map, new Date(o.now()));
		withAdultSignal += [...map.values()].filter((e) => adultSignals(e).length).length;
		films += ids.length;
		i += ids.length;
	}
	return { queries, films, remaining: todo.length - i, withAdultSignal };
}
