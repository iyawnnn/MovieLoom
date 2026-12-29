// Candidate retrieval for the companion: only films that exist in the catalog, from Wikidata-sourced columns.
// Candidate is built field by field from `films` and `credits`; YouTube data never enters here. Trakt contributes only
// ids of its `related` edges, as a small ranking boost (no Trakt text is read, shown or sent to a model).
//
// Three ways in, tried in this order:
//   1. "like X": X is found in the catalog (reco/reference.ts, under a typo too) or imported from Wikidata on demand, then
//      titles are ranked by story, themes and genre (catalog/semantic.ts), or by labels alone when neither is available.
//   2. A franchise named in the request (an acronym or words of a stored series name).
//      People and characters named with it, or on their own, are a condition on every way in (ai/entities.ts).
//   3. Genre, origin and era words (reco/parse.ts), ranked by how documented the film is; a request that describes a story
//      keeps only titles that are about it, however few.
// With `mode` set (Ask's Movies or TV Shows), every query is limited to that kind; a reference title may be of either.
import { and, asc, desc, eq, inArray, ne, sql, type SQL } from 'drizzle-orm';
import { filmsByIds, searchFilms } from '../catalog';
import {
	loadReference,
	MIN_SIM,
	semanticSearch,
	type QueryEmbedder,
	type SemanticHit
} from '../catalog/semantic';
import {
	displayTitle,
	posterFirst,
	relatedUsable,
	summaryCols,
	toSummary,
	visible
} from '../catalog/common';
import { tmdbEnabled } from '../providers';
import {
	credits,
	films,
	filmTmdb,
	people,
	related,
	series,
	seriesMembers,
	showDetails
} from '../db/schema';
import { aboutFrom, aboutSays, aboutTable, tmdbHas } from './about';
import { resolveNames, type Entity } from './entities';
import type { Db } from '../db/types';
import { franchisePicks, namedFranchise, type FranchiseNote } from '../franchise/companion';
import { getForYou } from '../personal/recommend';
import type { LookupResult } from '../ingest/ondemand';
import { editDistance, titleRequest } from '../reco/cues';
import {
	genreStems,
	contentWords,
	NEW_TOPIC,
	parseQuery,
	refines,
	TAGALOG_FUNCTION_WORDS,
	type Filter
} from '../reco/parse';
import { explainLimits, limitsFrom, readComparison, type Length } from '../reco/length';
import { readMedium } from '../reco/medium';
import { looseNames, readNames } from '../reco/names';
import { likelyTitle, titleSpans } from '../reco/reference';
import { isThemeWord, plainTheme, themeTerms } from '../reco/themes';
import { readTurn } from '../reco/turn';
import {
	CONCEPTS,
	RELEASE,
	TMDB_GENRE,
	described,
	milder,
	notSupernatural,
	tmdbGenreOr,
	trueCrime,
	wellRated
} from '../discover/concepts';
import { evidenceReason } from '../reco/reason';
import { englishBoost, hiddenGemScore, qualityScore } from '../catalog/quality';
import { CONCEPT_SCAN, CONCEPT_WORDS, EVIDENCE, extractExclusions } from '../reco/exclusions';
import { describeLink, genreWords, rankSimilar, type Traits } from '../reco/similar';
import type { FilmSummary, MediaKind, MediaScope } from '../../types';
import type { Verified } from './claims';
import { MAX_CANDIDATES, type Candidate, type Match } from './companion';

export interface RetrieveOptions {
	/** What the viewer chose to be shown, Movies or TV Shows. Enforced on every query; absent, the words of the request decide. */
	mode?: MediaKind;
	/** The previous user message, so a follow-up ("something older") keeps its topic. */
	previousText?: string;
	lastYears?: number[];
	/** Ids already recommended in this conversation: never offered again, and "newer" / "shorter" are judged against them. */
	shown?: string[];
	/** Embeds the request for meaning-based retrieval. Absent (AI off, quota spent, provider down): labels only. */
	semantic?: QueryEmbedder;
	/** Imports a film the catalog lacks (quota-aware, see ingest/ondemand.ts). Absent: the catalog alone answers. */
	lookup?: (title: string) => Promise<LookupResult>;
	/** What the previous turn resolved to ("horror, no supernatural"). Preferred over re-reading the previous message. */
	intent?: Partial<Filter>;
	/** Varies a "surprise me" pick from one request to the next. */
	seed?: string;
	/** Do not require evidence for "less violent" (the retry below, which then says it could not verify). Never set by a caller. */
	looseMilder?: boolean;
	/** Do not add the evidence concept that horror-without-the-supernatural implies (too few films had the evidence). */
	looseConcepts?: boolean;
	/** Offer films already shown again. Set by the retry below, never by a caller. */
	allowShown?: boolean;
	/** The signed-in viewer, so "what should I watch next" can read their watched log. Never sent to a model. */
	userId?: string;
}

/** Things the viewer should be told about how the answer was made. Rendered in their language by the handler. */
export type Note =
	| { kind: 'imported'; title: string }
	| { kind: 'corrected'; from: string; to: string }
	| { kind: 'lookup_limited' }
	/** The genre, place or date matched but nothing in the catalog is about the rest of the request. */
	| { kind: 'nearest' }
	| FranchiseNote
	/** A request for "something to watch" that could not be personal: not signed in, or too little in the library. */
	| { kind: 'not_personal'; signedIn: boolean }
	/** Fewer films than a full answer passed what the viewer ruled out; the rest lack the labels to prove it. */
	| { kind: 'few_verified'; count: number; ruledOut: string[] }
	/** "Leave out what I have watched" from a viewer who is not signed in: there is no log to read. */
	| { kind: 'watched_signin' }
	/** "Less violent" could not be checked against age ratings and tags for enough films, so the answer must not claim it. */
	| { kind: 'milder_unverified' }
	/** What "shorter" or "longer" was measured against, or that there was nothing to measure. */
	| { kind: 'length'; text: string }
	| { kind: 'length_unknown' }
	/** A one-word character name that several characters carry; `main`: one of them is clearly the best known. */
	| { kind: 'shared_name'; name: string; main: boolean }
	/** A name beside others that no credit or cast list has. */
	| { kind: 'unknown_name'; name: string };

export interface Retrieved {
	candidates: Candidate[];
	/** How many films the search found, those already shown included. */
	matched: number;
	/** Display summaries of the same films, for the response. */
	films: Map<string, FilmSummary>;
	/** True when the candidates were chosen by genre, origin, era, franchise or a "similar to" anchor, so each already fits. */
	structured: boolean;
	/** What retrieval matched; the template fallback words its lead-in from this. */
	match: Match;
	/** Fixed "why" text for picks chosen through an anchor ("Like X: ..."); the model cannot know it. */
	reasons: Map<string, string>;
	/** Claims about violence, the supernatural and twists that hold for EVERY film in the list (the only ones a reply may make). */
	verified: Verified;
	notes: Note[];
	/** What this turn understood the request to be, to carry into the next one. */
	intent: Filter;
	/** How this answer used the viewer's own library, so the reply can say so: never set for a signed-out viewer. */
	personal?: 'library' | 'watched';
}

/** The part of a sentence that names a film: a quoted span, else what follows "similar to" and friends. */
export function titleQuery(text: string): { query: string; similar: boolean } {
	const { query, similar } = titleRequest(text);
	return { query, similar };
}

/** How many a story or "like X" search hands to the model, which keeps the ones that fit. */
const NEEDED = 12;
/**
 * "Like X" offers only titles among this many closest to X in the whole catalog, whatever limits come on top: with a length and an
 * exclusion added, the best of what is left can be unrelated (measured: superhero shows start around the 50th for a crime drama).
 */
const CLOSEST = 40;
async function hasWatched(db: Db, userId: string): Promise<boolean> {
	const r = (await db.execute(
		sql`select 1 as x from watch_events where user_id = ${userId} limit 1`
	)) as { rows: unknown[] };
	return r.rows.length > 0;
}
const REWATCH =
	/\b(?:again|re-?watch\w*|watched before|seen before|already seen|ulit|uli(?:tin)?)\b/i;
/** "Recommend me something": no film, person or genre named, so the viewer's own library is the only thing to go on. */
const PICK_FOR_ME =
	/\b(?:recommend\w*|suggest\w*|surprise me|what (?:should|can|to) i (?:watch|see)|something to watch|anything good|any good|i(?:'| a)?m bored|bored|(?:movie|show|series) (?:for|tonight)|ano (?:ang )?(?:maganda|panoorin)|irekomenda|mungkahi)\b/i;
/** The people and characters a request names, as one condition: the titles they are in. */
interface Cast {
	label: string;
	by: boolean;
	/** Each title, with who is in it. */
	films: Map<string, string>;
	others: Set<string>;
	known: Entity[];
	notes: Note[];
	/** The request without them, and their own words, for the next turn. */
	rest: string;
	said: string;
}
async function namedCast(db: Db, text: string, loose: boolean): Promise<Cast | null> {
	const lists = loose
		? looseNames(text).map((n) => ({ names: [n], any: false, start: -1, cueEnd: -1 }))
		: readNames(text);
	const flat = lists.flatMap((l) => l.names);
	if (!flat.length) return null;
	const found = await resolveNames(db, flat);
	const known: Entity[] = [];
	const missing: string[] = [];
	const cut: [number, number][] = [];
	let films: Map<string, string> | null = null;
	const said: string[] = [];
	for (const l of lists) {
		const at = flat.indexOf(l.names[0]);
		const hits = found.slice(at, at + l.names.length);
		if (!hits.some(Boolean) || (loose && films)) continue;
		let mine: Map<string, string> | null = null;
		let end = l.cueEnd;
		if (!loose) cut.push([l.start, l.cueEnd]);
		for (const [i, h] of hits.entries()) {
			const name = l.names[i];
			if (h || name.proper) {
				const words = h?.said ?? name.tries[0];
				const from = text.indexOf(words, Math.max(0, l.cueEnd));
				// "Where X appears": the verb goes with the name.
				const verb = /^\s+(?:appears?|shows? up|is in)\b/i.exec(text.slice(from + words.length));
				const to = from + words.length + (verb?.[0].length ?? 0);
				if (from >= 0) {
					cut.push([from, to]);
					end = Math.max(end, from + words.length);
				}
			}
			if (!h) {
				if (name.proper) missing.push(name.tries[0]);
				continue;
			}
			known.push(h.entity);
			const add: Map<string, string> = h.entity.films;
			if (!mine) mine = new Map(add);
			else if (l.any) for (const [id, why] of add) mine.set(id, mine.get(id) ?? why);
			else mine = both(mine, add);
		}
		films = films ? both(films, mine!) : mine;
		said.push(loose ? `with ${flat[at].tries[0]}` : text.slice(l.start, end));
	}
	if (!films) return null;
	let rest = text;
	for (const [a, b] of cut.sort((x, y) => y[0] - x[0]))
		rest = `${rest.slice(0, a)} ${rest.slice(b)}`;
	// What joined the names ("and", a comma) joins nothing now.
	rest = rest.replace(/(?:\s*(?:,|&|\b(?:and|or|as)\b))+\s*$/i, ' ');
	const others = new Set(known.flatMap((e) => [...e.others]).filter((id) => films.has(id)));
	return {
		label: [...new Set(known.map((e) => e.name))].join(lists.some((l) => l.any) ? ' or ' : ' and '),
		by: known.every((e) => e.by),
		films,
		others,
		known,
		notes: missing.map((name): Note => ({ kind: 'unknown_name', name })),
		rest: rest.replace(/\s+/g, ' ').trim(),
		said: said.join(' ').slice(0, 80)
	};
}
/** Titles in both, with both reasons unless they say the same. */
function both(a: Map<string, string>, b: Map<string, string>): Map<string, string> {
	const out = new Map<string, string>();
	for (const [id, why] of a) {
		const too = b.get(id);
		if (too) out.set(id, why.includes(too) ? why : too.includes(why) ? too : `${why}; ${too}`);
	}
	return out;
}
/**
 * Content words of a topic phrase the request introduces ("set in Paris", "about time travel"). Words the vocabulary
 * already reads as a genre, place, era or length are left to it; every word left must show up in the film's labels or
 * lead, so a topic nobody can verify returns nothing rather than popular films.
 */
function topicWords(text: string): string[] {
	const rest = extractExclusions(text).rest;
	const out: string[] = [];
	for (const m of rest.matchAll(
		/\b(?:set in|takes? place in|taking place in|about|involving|centred on|centered on)\s+(?:an?\s+|the\s+)?([\p{L}][\p{L}'-]*(?:\s+[\p{L}][\p{L}'-]*){0,2})/giu
	)) {
		for (const w of m[1].split(/\s+/)) {
			const word = norm(w);
			if (/^(?:but|and|or|not|from|in|that|where|with|nothing|without|movies?|films?)$/.test(word))
				break;
			if (word.length < 4 || UNUSED_STOP.has(word) || OPENERS.has(word)) continue;
			const g = parseQuery(word);
			if (g.genres.length || g.themes?.length || g.origin || g.countries?.length) continue;
			if (!out.includes(word)) out.push(word);
		}
	}
	return out.slice(0, 3);
}
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const UNUSED_STOP = new Set([
	...TAGALOG_FUNCTION_WORDS,
	...`minute minutes language instead ones prefer actually show shows series tv television season seasons episode episodes title titles binge recs pls plz about above after again also another anything around because been before being best between both come could does doing down each ever even every film films find from gave give going good great have having here into just kind know like look looking make many might more most movie movies much need never nothing only other over pelikula please really recommend recommendation same should show some someone something sort still such suggest sure take tell than that their them then there these they thing think this those through today tonight under until very want watch watching well were what when where which while will with without would your yung para mga gusto ngayon naman talaga lang kasi pero kung para ito iyon iyan ang nang may mayroon walang parang katulad`.split(
		/\s+/
	)
]);
/**
 * Content words of the request that the filter did not use, for the footnote on a plain genre listing. A word counts as
 * used when parsing it alone gives a genre, place, era or runtime. Conservative: short, common and unrecognised-but-
 * harmless words are skipped, at most three are named.
 */
function unusedWords(text: string, max = 3, minLength = 4): string[] {
	const out: string[] = [];
	for (const w of norm(text).split(' ')) {
		if (w.length < minLength || UNUSED_STOP.has(w) || out.includes(w)) continue;
		const g = parseQuery(w);
		const used =
			g.genres.length ||
			g.themes?.length ||
			g.origin ||
			g.countries?.length ||
			g.excludeGenres?.length ||
			g.maxRuntime ||
			g.after !== null ||
			g.before !== null ||
			g.exclude.length;
		if (!used) out.push(w);
		if (out.length === max) break;
	}
	return out;
}
// The catalog's genre labels are Wikidata's ("boxing film", "courtroom drama"). Their words are a vocabulary the request
// can use without anyone listing genres here. One copy per server instance, ten minutes.
const GENERIC_LABEL_WORDS = new Set(
	'short film films fiction drama dramas comedy fantasy movie movies television series based story feature'.split(
		' '
	)
);
let labelVocab: { at: number; words: Set<string> } | null = null;
async function genreLabelWords(db: Db): Promise<Set<string>> {
	if (labelVocab && Date.now() - labelVocab.at < 10 * 60_000) return labelVocab.words;
	const r = (await db.execute(
		sql`select distinct g from ${films}, unnest(${films.genres}) as g where ${films.tier} <> 'C'`
	)) as { rows: { g: string }[] };
	const words = new Set<string>();
	// Only labels that are one word plus "film" ("boxing film"): the word then means the genre, where a word inside
	// "martial arts film" or "short film" does not.
	for (const { g } of r.rows) {
		const m = /^(\p{L}{4,}) film$/u.exec(norm(g));
		if (m && !GENERIC_LABEL_WORDS.has(m[1])) words.add(m[1]);
	}
	labelVocab = { at: Date.now(), words };
	return words;
}
async function catalogGenreWords(db: Db, text: string, have: string[]): Promise<string[]> {
	const words = unusedWords(text, 8).filter((w) => !have.includes(w));
	if (!words.length) return [];
	const vocab = await genreLabelWords(db);
	const out: string[] = [];
	for (const w of words) {
		const hit = [w, w.replace(/(?:ies|s)$/, (m) => (m === 'ies' ? 'y' : ''))].find((x) =>
			vocab.has(x)
		);
		if (hit && !out.includes(hit)) out.push(hit);
		if (out.length === 2) break;
	}
	return out;
}
const POOL_LIMIT = 3000;
const norm = (s: string) =>
	s
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9 ]+/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
const hasPhrase = (text: string, phrase: string) => ` ${norm(text)} `.includes(` ${norm(phrase)} `);

/** 1 for identical, 0 for nothing alike, on normalised text: 0.8 forgives about two typos in a short title. */
export function likeness(a: string, b: string): number {
	const [x, y] = [norm(a), norm(b)];
	const long = Math.max(x.length, y.length);
	return long ? 1 - editDistance(x, y, long) / long : 0;
}
const SAME_TITLE = 0.8;

const NOTABLE = sql<number>`coalesce((${films.src}->'sitelinks'->>'value')::int, 0)`;

// ---- anchor ("like X") ---------------------------------------------------------------------------------------------

/**
 * The catalog film a "like X" request names. The title must appear in the request, or be a near spelling of it:
 * the answer always says which film it took, so a wrong guess shows and can be corrected. Mature and unrated films
 * are found too (the viewer named it); what is recommended is filtered separately.
 */
async function resolveAnchor(db: Db, variants: string[], medium?: MediaScope) {
	for (const v of variants) {
		const hits = await searchFilms(db, v, { limit: 6, kind: 'all' });
		let best: { s: FilmSummary; like: number } | null = null;
		for (const s of hits) {
			const titles = [s.title, s.titleOriginal].filter(
				(t): t is string => !!t && norm(t).length >= 2
			);
			const like = Math.max(
				0,
				...titles.map((t) => (hasPhrase(v, t) || hasPhrase(t, v) ? 1 : likeness(v, t)))
			);
			// A long title can carry two slips ("Shuter Ilend"); a short one cannot without becoming a different word.
			const need = Math.max(...titles.map((t) => norm(t).length), 0) >= 12 ? 0.75 : SAME_TITLE;
			// A film and a show can share a name: the kind asked for wins the tie.
			const rank = like + (s.kind === medium ? 0.01 : 0);
			if (like >= need && (!best || rank > best.like)) best = { s, like: rank };
		}
		if (best) return { film: best.s, variant: v };
	}
	return null;
}

/**
 * A title the request compares to, by its exact name: every run of words after "like", "with the feel of" and so on is
 * looked up at once, and the longest one the catalog knows wins. Either kind counts, whatever is being recommended.
 */
async function exactReference(db: Db, raw: string, wanted?: MediaKind) {
	const spans = titleSpans(raw).filter(
		// "Movies like horror": a lone vocabulary word is a genre unless it is written as a name.
		(s) =>
			s.words > 1 ||
			/\p{Lu}\S*\W*$/u.test(raw.slice(s.start, s.end)) ||
			!parseQuery(s.key).genres.length
	);
	if (!spans.length) return null;
	// Two titles can share a name: the kind being asked for is the likelier one.
	const likelier = wanted ?? readMedium(raw).medium;
	const rows = await db
		.select({ ...summaryCols, keys: films.titleKeys, q: qualityScore })
		.from(films)
		.where(
			and(
				ne(films.tier, 'C'),
				sql`${films.titleKeys} && array[${sql.join(
					[...new Set(spans.map((s) => s.key))].map((k) => sql`${k}`),
					sql`, `
				)}]::text[]`
			)
		);
	let best: { film: FilmSummary; title: string; start: number; end: number; rank: number } | null =
		null;
	for (const { keys, q, ...r } of rows)
		for (const s of spans)
			if (keys.includes(s.key)) {
				const rank =
					s.words * 10 +
					(s.year && s.year === r.year ? 5 : 0) +
					(s.kind && s.kind === r.kind ? 3 : 0) +
					(r.kind === likelier ? 0.3 : 0) +
					Number(q);
				if (!best || rank > best.rank)
					best = { film: toSummary(r), title: s.title, start: s.start, end: s.end, rank };
			}
	return best;
}
/** Keywords that would give an ending away are never shown as the reason for a pick. */
export const SPOILER =
	/twist|surprise|imaginary|(split|multiple|dual) personalit|unreliable|(secret|hidden|double|dual|fake|false|mistaken|stolen) identity|identity (swap|theft)|impost[oe]r|reveal|dead|death|killer|murderer|culprit|traitor|betray|double[- ]cross|false memor|hallucinat|\bclon(e|es|ed|ing)\b|suicid|\bfaked\b|\bendings?\b|villain arrested/i;

async function loadTraits(
	db: Db,
	id: string
): Promise<Traits & { title: string; genres: string[] }> {
	const [f] = await db
		.select({
			id: films.id,
			title: displayTitle,
			year: films.year,
			genres: films.genres
		})
		.from(films)
		.where(eq(films.id, id));
	const people_ = await db
		.select({ personId: credits.personId, role: credits.role })
		.from(credits)
		.where(and(eq(credits.filmId, id), inArray(credits.role, ['director', 'cast'])));
	const sm = await db
		.select({ seriesId: seriesMembers.seriesId })
		.from(seriesMembers)
		.where(eq(seriesMembers.filmId, id));
	const lists = await listSeriesIds(db);
	return {
		id,
		title: f.title,
		year: f.year,
		genres: f.genres,
		directors: people_.filter((p) => p.role === 'director').map((p) => p.personId),
		cast: people_.filter((p) => p.role === 'cast').map((p) => p.personId),
		seriesIds: sm.map((m) => m.seriesId).filter((x) => !lists.has(x))
	};
}

/** A genre stem is carried by Wikidata's label or, while TMDB is on, by TMDB's genre name (Wikidata leaves 850 films unlabelled). */
const like = (stem: string) =>
	sql`(exists (select 1 from unnest(${films.genres}) as g where g ilike ${'%' + stem.replace(/[%_\\]/g, '') + '%'}) or ${tmdbHas('genres', stem)})`;
/** A theme ("coming of age") is also a TMDB keyword while TMDB is on. */
const likeTheme = (stem: string) => sql`(${like(stem)} or ${tmdbHas('keywords', stem)})`;
const anyOf = (preds: SQL[]) => sql`(${sql.join(preds, sql` or `)})`;
const idList = (ids: string[]) =>
	sql.join(
		ids.map((i) => sql`${i}`),
		sql`, `
	);

/** Films that could be "like" the anchor: they share one of its rarer genre words, a person or a franchise. */
async function loadPool(
	db: Db,
	a: Traits,
	extra: SQL[],
	kind: MediaScope
): Promise<Array<{ s: FilmSummary; t: Traits }>> {
	const words = [...new Set(a.genres.flatMap(genreWords))];
	// A word on most films ("drama") would pull in the whole catalog and says little: use it only when it is rare enough.
	const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(films);
	const counts: Record<string, number> = words.length
		? await db
				.select(
					Object.fromEntries(
						words.map((w, i) => [
							'c' + i,
							sql<number>`count(*) filter (where exists (select 1 from unnest(${films.genres}) as g where g ilike ${'%' + w.replace(/[%_\\]/g, '') + '%'}))::int`
						])
					)
				)
				.from(films)
				.then((r) => r[0] as Record<string, number>)
		: {};
	const usable = words.filter((_, i) => (counts['c' + i] ?? 0) <= Math.max(60, n * 0.25));
	const preds: SQL[] = usable.map(like);
	const people_ = [...a.directors, ...a.cast].slice(0, 40);
	if (people_.length)
		preds.push(
			sql`exists (select 1 from ${credits} where ${credits.filmId} = ${films.id} and ${credits.personId} in (${idList(people_)}))`
		);
	if (a.seriesIds.length)
		preds.push(
			sql`exists (select 1 from ${seriesMembers} where ${seriesMembers.filmId} = ${films.id} and ${seriesMembers.seriesId} in (${idList(a.seriesIds)}))`
		);
	if (!preds.length) return [];
	const lists = await listSeriesIds(db);
	const rows = await db
		.select({
			...summaryCols,
			dirs: sql<
				string[]
			>`array(select ${credits.personId} from ${credits} where ${credits.filmId} = ${films.id} and ${credits.role} = 'director')`,
			cast: people_.length
				? sql<
						string[]
					>`array(select ${credits.personId} from ${credits} where ${credits.filmId} = ${films.id} and ${credits.role} = 'cast' and ${credits.personId} in (${idList(people_)}))`
				: sql<string[]>`'{}'::text[]`,
			ser: sql<
				string[]
			>`array(select ${seriesMembers.seriesId} from ${seriesMembers} where ${seriesMembers.filmId} = ${films.id})`
		})
		.from(films)
		.where(and(visible({ kind }), ne(films.id, a.id), anyOf(preds), ...extra))
		.orderBy(desc(NOTABLE), asc(films.id))
		.limit(POOL_LIMIT);
	return rows.map(({ dirs, cast, ser, ...r }) => ({
		s: toSummary(r),
		t: {
			id: r.id,
			year: r.year,
			genres: r.genres,
			directors: dirs ?? [],
			cast: cast ?? [],
			seriesIds: (ser ?? []).filter((x) => !lists.has(x))
		}
	}));
}

// ---- franchise -----------------------------------------------------------------------------------------------------

let seriesCache: { at: number; rows: Array<{ id: string; name: string }> } | null = null;
async function allSeries(db: Db) {
	if (!seriesCache || Date.now() - seriesCache.at > 10 * 60_000)
		seriesCache = {
			at: Date.now(),
			rows: await db.select({ id: series.id, name: series.name }).from(series)
		};
	return seriesCache.rows;
}
const listSeriesIds = async (db: Db) =>
	new Set((await allSeries(db)).filter((x) => isListSeries(x.name)).map((x) => x.id));
/** Test hook: the series list is cached per process. */
export const resetSeriesCache = () => (seriesCache = null);

/** Wikidata "part of the series" also holds rankings and catalogues ("100 Greatest Films", "list of ... films"): not franchises. */
export const isListSeries = (name: string) =>
	/^list of\b|\bgreatest\b|\bbest (?:films|movies)\b|\btop \d+|\branking\b|\b\d+ (?:films|movies)\b/i.test(
		name
	);

const SERIES_NOISE = new Set([
	'the',
	'of',
	'a',
	'an',
	'and',
	'list',
	'series',
	'films',
	'film',
	'movies',
	'trilogy',
	'collection',
	'saga',
	'franchise'
]);

/** Initials of each leading run of three or more words: "Marvel Cinematic Universe Phase Three" -> mcu, mcup, mcupt. */
function acronyms(name: string): string[] {
	const w = norm(name)
		.split(' ')
		.filter((x) => x && !SERIES_NOISE.has(x));
	const out: string[] = [];
	for (let k = 3; k <= w.length; k++)
		out.push(
			w
				.slice(0, k)
				.map((x) => x[0])
				.join('')
		);
	return out;
}

/** Stored series the request names: its words appear in the name, or it is the name's initials. */
async function namedSeries(
	db: Db,
	text: string,
	query = ''
): Promise<Array<{ id: string; name: string }>> {
	// "Only the ones before 2000" names a date, not the Before trilogy.
	const undated = text.replace(
		/\b(?:before|after|since|until|from|in|by)\s+(?:the\s+)?(?:\d{2,4}s?|\d0'?s)\b/gi,
		' '
	);
	const spoken = norm(undated)
		.split(' ')
		.filter((w) => !SERIES_NOISE.has(w));
	const t = ` ${spoken.join(' ')} `;
	const tokens = new Set(norm(text).split(' '));
	// A one-word series name ("Scary Movie") is also an ordinary word: inside a request for a genre, place or era it is the
	// description, and only the bare name asks for the series.
	const generic = (c: string) =>
		c.split(' ').every((w) => /^(?:movies?|films?)$/.test(w) || parseQuery(w).genres.length > 0);
	const g = parseQuery(text);
	const descriptive = !!(g.genres.length || g.origin || g.countries?.length);
	const bareName = norm(query || text);
	// A request that is only one word ("<brand> movies") names a series by its first word.
	const lone = norm(query)
		.split(' ')
		.filter((w) => !SERIES_NOISE.has(w));
	const first = lone.length === 1 && lone[0].length >= 5 ? lone[0] : null;
	return (await allSeries(db)).filter(({ name }) => {
		const core = norm(name)
			.split(' ')
			.filter((x) => !SERIES_NOISE.has(x))
			.join(' ');
		if (descriptive && generic(core) && bareName !== norm(name)) return false;
		if (core.length >= 4 && t.includes(` ${core} `)) return true;
		if (first && core.split(' ')[0] === first) return true;
		return acronyms(name).some((a) => a.length >= 3 && tokens.has(a));
	});
}

// ---- main ----------------------------------------------------------------------------------------------------------

/** Words for what a filter matched ("horror", "Filipino", "1990s"): nothing the request did not say. */
function describe(f: Filter): string[] {
	const terms = [...f.genres, ...(f.themes ?? [])];
	const [lo, hi] = [f.minSeasons, f.maxSeasons];
	if (f.mini) terms.push('miniseries');
	if (lo && lo === hi) terms.push(`${lo} season${lo === 1 ? '' : 's'}`);
	else if (lo) terms.push(`${lo} or more seasons`);
	else if (hi) terms.push(`at most ${hi} season${hi === 1 ? '' : 's'}`);
	if (f.maxEpisodes) terms.push(`at most ${f.maxEpisodes} episodes`);
	if (f.minEpisodes) terms.push(`at least ${f.minEpisodes} episodes`);
	if (f.ended !== undefined) terms.push(f.ended ? 'finished' : 'still running');
	if (f.origin) terms.push(f.origin === 'PH' ? 'Filipino' : 'international');
	if (f.after !== null && f.before !== null && f.before - f.after === 11)
		terms.push(`${f.after + 1}s`);
	else {
		if (f.after !== null) terms.push(`after ${f.after}`);
		if (f.before !== null) terms.push(`before ${f.before}`);
	}
	return terms;
}

/** Years and lengths of titles already shown, so "newer" and "shorter" have something to be relative to. */
async function shownFacts(db: Db, ids: string[]) {
	if (!ids.length) return { years: [] as number[], lengths: [] as Length[] };
	const rows = await db
		.select({
			year: films.year,
			runtime: films.runtime,
			kind: films.kind,
			seasons: showDetails.seasons,
			episodes: showDetails.episodes
		})
		.from(films)
		.leftJoin(showDetails, eq(showDetails.filmId, films.id))
		.where(inArray(films.id, ids.slice(-12)));
	return {
		years: rows.flatMap((r) => (r.year === null ? [] : [r.year])),
		lengths: rows as Length[]
	};
}
const OPENERS = new Set(
	'a an the i im ive id any anything something someone some what which who whats show give find suggest recommend recommended recommendations tell need want looking can could please help let do does how good great best top new old recent latest funny scary slow quiet cozy dark sad happy romantic gritty epic classic nice movies movie films film shows tv series pelikula pelikulang mga ano gusto may meron pwede paki ayoko yung'.split(
		' '
	)
);
/** A capitalised word that is not a sentence opener usually names a film, person or franchise ("Deadpool", "Guardians of the Galaxy"). */
export function namesSomething(text: string): boolean {
	const words = text
		.replace(/[^\p{L}\p{N}' ]+/gu, ' ')
		.split(/\s+/)
		.filter(Boolean);
	return words.some(
		(w, i) =>
			/^\p{Lu}/u.test(w) &&
			w !== 'I' &&
			!/^I'/.test(w) &&
			(i > 0 ||
				(!OPENERS.has(w.toLowerCase().replace(/'/g, '')) &&
					!!contentWords(w).length &&
					!isThemeWord(w)))
	);
}
/**
 * What the viewer ruled out, as SQL. A film passes only on evidence: no label, title or series carries the excluded
 * thing, and when the requested genre is a loose label ("horror") the film also carries a specific one. Silent labels
 * are not a pass.
 */
function exclusionWhere(f: Filter): SQL[] {
	const out: SQL[] = [];
	for (const g of f.excludeGenres ?? []) {
		out.push(sql`not ${anyOf(genreStems(g).map(like))}`);
		// The first sentence of the lead names what a film is ("a romantic comedy"); labels alone miss it.
		if (!CONCEPT_WORDS[g] && genreStems(g).length)
			out.push(sql`not ${aboutSays('\\m(' + genreStems(g).map(escapeRe).join('|') + ')', 220)}`);
		const words = CONCEPT_WORDS[g];
		if (words) {
			const re = '\\m(' + [...words, ...(CONCEPT_SCAN[g] ?? [])].join('|') + ')';
			// Titles and the Wikipedia lead say what the labels leave out ("a trio of witches"). A film with no lead has nothing
			// that could clear it, so it is not offered: unknown is not a pass.
			out.push(sql`${films.searchText} !~ ${re}`);
			out.push(sql`exists (select 1 from ${aboutFrom()} where film_id = ${films.id})`);
			out.push(sql`not ${aboutSays(re)}`);
		}
		if (g === 'true crime') out.push(sql`not ${trueCrime()}`);
	}
	for (const t of f.excludeTerms ?? []) {
		const pat = '%' + t.replace(/[%_\\]/g, '') + '%';
		out.push(sql`${films.searchText} not like ${pat}`);
		out.push(
			sql`not exists (select 1 from ${seriesMembers} inner join ${series} on ${series.id} = ${seriesMembers.seriesId} where ${seriesMembers.filmId} = ${films.id} and ${series.name} ilike ${pat})`
		);
		// Who is in it and what its lead says: a name ruled out must not appear in either.
		out.push(
			sql`not exists (select 1 from ${credits} inner join ${people} on ${people.id} = ${credits.personId} where ${credits.filmId} = ${films.id} and ${people.searchText} like ${pat})`
		);
		out.push(sql`not ${aboutSays('\\m' + t.replace(/[^a-z0-9' -]/g, ''))}`);
	}
	if (out.length)
		for (const g of f.genres)
			if (EVIDENCE[g])
				out.push(
					anyOf([
						...EVIDENCE[g].map(like),
						aboutSays('\\m(' + g + '|' + EVIDENCE[g].join('|') + ')')
					])
				);
	return out;
}
const PRONOUN =
	/^(?:that|this|it|them|those|these|the same|same|ito|iyon|iyan|gan(?:un|on|oon|ito|yan))(?: one)?$/i;

/**
 * Candidates for one message. A refinement ("only Filipino movies") may leave too few once what was shown is removed;
 * then the earlier films that still fit are allowed back. "More" never repeats, and is loosened only if the request itself
 * was: `matched` counts the films already shown too.
 */
export async function retrieveCandidates(
	db: Db,
	text: string,
	o: RetrieveOptions = {}
): Promise<Retrieved> {
	let first = await retrieveOnce(db, text, o);
	// "Less violent" is held to evidence (age rating, no violence tags). When too few films can prove it, offer the closest
	// films but say that it could not be verified, rather than claim it.
	if (
		first.intent.concepts?.includes('non_supernatural_horror') &&
		!o.looseConcepts &&
		first.matched < 3
	) {
		const loose = await retrieveOnce(db, text, { ...o, looseConcepts: true });
		if (loose.matched > first.matched) first = loose;
	}
	if (first.intent.milder && !o.looseMilder && first.matched < 3) {
		const loose = await retrieveOnce(db, text, { ...o, looseMilder: true });
		if (loose.matched > first.matched) {
			loose.notes.push({ kind: 'milder_unverified' });
			first = loose;
		}
	}
	if (
		first.candidates.length >= 3 ||
		!o.shown?.length ||
		first.intent.more ||
		first.intent.surprise
	)
		return first;
	const again = await retrieveOnce(db, text, { ...o, allowShown: true });
	return again.candidates.length > first.candidates.length ? again : first;
}

/** Nothing is searched: the request is for the other kind, and what the conversation was about stays as it was. */
const conflict = (o: RetrieveOptions, to: MediaKind, title?: string): Retrieved => ({
	candidates: [],
	matched: 0,
	films: new Map(),
	structured: false,
	match: { kind: 'other_mode', to, ...(title ? { title } : {}) },
	reasons: new Map(),
	verified: { milder: false, noSupernatural: false, twist: false },
	notes: [],
	intent: { ...parseQuery('', o.intent), ...o.intent }
});

const personMatch = (c: Cast): Match => ({
	kind: 'person',
	name: c.label,
	...(c.by ? { by: true } : {})
});

async function retrieveOnce(db: Db, rawText: string, o: RetrieveOptions): Promise<Retrieved> {
	const notes: Note[] = [];
	// The title a request compares to is read first and cut out, so its words are never taken for a genre, a topic or a mood.
	const exact = await exactReference(db, rawText, o.mode);
	let anchor: { film: FilmSummary } | null = exact;
	/** The request without the title's own words ("The Longest Yard"), its comparison still in it. */
	const asked = exact ? rawText.replace(exact.title, ' ') : rawText;
	const rest = exact
		? `${rawText.slice(0, exact.start)} ${rawText.slice(exact.end)}`.replace(
				/\b(?:like|similar to) (?:it|that|this|them)\b/i,
				' '
			)
		: rawText;
	// Instructions to the assistant ("more", "don't repeat", "five more") and evidence concepts ("plot twist") come next, so they
	// can never become a title, a term to exclude or a topic.
	const said = readMedium(rest, o.mode === 'show');
	const turn = readTurn(said.text);
	// "Psychological thrillers like X": with the concept phrase taken out only "like X" is left, which is still a request for films like X.
	let text =
		turn.concepts.length && /^(?:like|similar to)\b/i.test(turn.text)
			? `movies ${turn.text}`
			: turn.text;
	const reset = NEW_TOPIC.test(rawText);
	/** A request that only bends the last one ("newer ones"), read before the names are cut out of it. */
	const refining = !text.trim() || refines(text);
	let cast = await namedCast(db, text, false);
	if (cast) text = cast.rest;
	let req = exact ? { query: exact.film.title, similar: true, variants: [] } : titleRequest(text);
	// "X movies": a name with no cue, unless the words are a franchise or a title.
	if (!cast && !req.similar) {
		const loose = await namedCast(db, text, true);
		const taken =
			loose &&
			((await namedFranchise(db, text, req.query)) ||
				(await namedSeries(db, text, req.query)).length ||
				(!loose.label.includes(' ') &&
					(await searchFilms(db, req.query, { kind: o.mode ?? 'all', limit: 3 })).some(
						(x) => norm(x.title) === norm(req.query)
					)));
		if (loose && !taken) {
			cast = loose;
			text = loose.rest;
			req = titleRequest(text);
		}
	}
	// "Newer ones", "more": still with whoever the last answer was about.
	if (!cast && !reset && !req.similar && o.intent?.names && (turn.more || turn.unseen || refining))
		cast = await namedCast(db, o.intent.names, false);
	const pronoun = req.similar && !exact && req.variants.some((v) => PRONOUN.test(v));
	// "Less intense", "something like that but newer", "ones I haven't seen": still about the title the last answer was built around.
	if (
		!anchor &&
		!reset &&
		o.intent?.anchorId &&
		(pronoun || !req.similar || !req.query.trim()) &&
		(pronoun || turn.more || turn.unseen || refining)
	) {
		const [film] = await filmsByIds(db, [o.intent.anchorId]);
		if (film) anchor = { film };
	}
	const kept = !!anchor && !exact;
	if (pronoun && !anchor) {
		// "X was great, anything like it?": X is in this message, else in the one before.
		const before = o.previousText ? titleRequest(o.previousText) : null;
		const query = likelyTitle(rawText);
		if (query) req = { query, similar: true, variants: [query] };
		else if (before?.similar) req = { ...req, variants: before.variants, query: before.query };
		else req = { query: text, similar: false, variants: [text] };
	}
	if (kept) req = { query: anchor!.film.title, similar: true, variants: [] };
	const wanted = o.mode ?? said.medium;
	if (req.similar && !anchor) {
		const typo = await resolveAnchor(db, req.variants, wanted);
		let hit = typo;
		if (!hit && o.lookup && wanted !== 'show') {
			const r = await o.lookup(req.query);
			if (r.status === 'imported') {
				hit = await resolveAnchor(db, req.variants);
				if (hit) notes.push({ kind: 'imported', title: hit.film.title });
			} else if (r.status === 'denied' && r.reason !== 'recent_miss' && r.reason !== 'disabled')
				notes.push({ kind: 'lookup_limited' });
		}
		if (hit) {
			anchor = hit;
			if (likeness(hit.variant, hit.film.title) < 0.98 && !hasPhrase(hit.variant, hit.film.title))
				notes.push({ kind: 'corrected', from: hit.variant, to: hit.film.title });
			text = text.replace(new RegExp(escapeRe(hit.variant), 'i'), ' ');
		}
	}
	const similar = req.similar;
	// The other kind was asked for in so many words: say so and offer to switch, rather than answer with the wrong one.
	// ("The X series" is also how people say a run of films, so a franchise of that name is not a conflict.)
	const bareSeries =
		said.medium === 'show' &&
		/\bseries\b/i.test(rest) &&
		!/\b(?:tv|television|shows?|episodes?|seasons?|mini-?series|limited)\b/i.test(rest);
	const other: MediaKind = o.mode === 'film' ? 'show' : 'film';
	if (
		o.mode &&
		(said.medium === other ||
			(o.mode === 'film' &&
				!!(said.minSeasons || said.maxSeasons || said.maxEpisodes || said.mini))) &&
		!(
			bareSeries &&
			((await namedFranchise(db, text, req.query)) ||
				(await namedSeries(db, text, req.query)).length)
		)
	)
		return conflict(o, other);
	const shown = o.shown ?? [];
	const facts = await shownFacts(db, shown);
	const lastYears = o.lastYears?.length ? o.lastYears : facts.years;
	const carried = o.intent ?? (o.previousText && !similar ? parseQuery(o.previousText) : {});
	// A change of mode keeps what the request is about and drops what only fitted the other kind: lengths, years, seasons.
	const switched = !!o.mode && !!carried.medium && carried.medium !== o.mode;
	const prev: Partial<Filter> = switched ? { ...carried, maxRuntime: undefined } : carried;
	const f = parseQuery(text, {
		...(similar && !kept ? {} : prev),
		lastYears: switched ? [] : lastYears
	});
	// Words the vocabulary does not know but the catalog's own genre labels do ("boxing", "western", "courtroom").
	if (!similar)
		f.genres = [
			...f.genres,
			...(await catalogGenreWords(db, extractExclusions(text).rest, f.genres))
		];
	// "A movie about boxing": when the catalog's own label covers every word, the label is the request.
	const labelled = (w: string) =>
		f.genres.includes(w) ||
		f.genres.includes(w.replace(/s$/, '')) ||
		// "Comedies with X": the genre is all that is left to describe.
		(!!cast && parseQuery(w).genres.length > 0);
	if (f.query && contentWords(f.query).every(labelled)) f.query = undefined;
	// The turn's own words win; otherwise what the last answer was about carries over, unless this one names a new genre.
	const newGenre = f.genres.some((g) => !(o.intent?.genres ?? []).includes(g));
	const carry = <K extends 'concepts' | 'obscure' | 'acclaimed' | 'release'>(k: K) =>
		newGenre || (similar && !kept) || reset ? undefined : o.intent?.[k];
	f.concepts = turn.concepts.length ? turn.concepts : (carry('concepts') ?? []);
	f.obscure = turn.obscure || (!!carry('obscure') && !turn.acclaimed);
	f.acclaimed = turn.acclaimed || (!!carry('acclaimed') && !turn.obscure);
	f.release = turn.release ?? carry('release') ?? undefined;
	// Films, shows or both: said now, else as before in this conversation. A change of kind drops the limits only shows have.
	const before = reset || switched ? undefined : o.intent;
	f.medium =
		o.mode ??
		said.medium ??
		before?.medium ??
		(reset || !o.previousText ? undefined : readMedium(o.previousText).medium);
	// "Like X but shorter" is measured against X; "something shorter" against the titles last shown. A repeat ("more") keeps the
	// limits already worked out, or each press would tighten them.
	const comparison = turn.more && (kept || !anchor) ? null : readComparison(asked);
	const measured = comparison && anchor && (!kept || !facts.lengths.length) ? anchor.film : null;
	const LENGTHS = [
		...(['minSeasons', 'maxSeasons', 'minEpisodes', 'maxEpisodes'] as const),
		...(['minTotal', 'maxTotal'] as const)
	];
	const says = (bound: string) => LENGTHS.some((k) => k.startsWith(bound) && said[k] !== undefined);
	const stated = said.mini || says('m');
	// "Shorter, two seasons at most" says how short: the titles last shown have nothing to add.
	const compared = stated && !measured ? null : comparison;
	let limits: ReturnType<typeof limitsFrom> = null;
	if (compared) {
		const than = measured ? (await shownFacts(db, [measured.id])).lengths : facts.lengths;
		const of = f.medium === 'film' || f.medium === 'show' ? f.medium : than[0]?.kind;
		limits = of ? limitsFrom(compared, than, of) : null;
		const text = measured && limits && explainLimits(measured.title, than[0], limits);
		if (text) notes.push({ kind: 'length', text });
		// Any film is shorter than a show: nothing to measure, and nothing to excuse.
		else if (!limits && !(of === 'film' && compared.dir === 'shorter' && than.length))
			notes.push({ kind: 'length_unknown' });
	}
	// What was said or compared now wins; a limit it contradicts goes, and every other one stays with the conversation.
	const lasting = newGenre || (similar && !kept) ? undefined : before;
	const against = compared && limits ? (compared.dir === 'shorter' ? 'min' : 'max') : null;
	// A stated ceiling keeps the other ceilings, a floor the other floors; an exact number or a looser one starts over.
	const bound = says('min') === says('max') ? null : says('max') ? 'max' : 'min';
	const looser = LENGTHS.some((k) => {
		const [now, was] = [said[k], lasting?.[k]];
		return now !== undefined && was !== undefined && (bound === 'max' ? now > was : now < was);
	});
	const keeps = (k: string) =>
		!(against && k.startsWith(against)) &&
		(!stated || (!!bound && !looser && k !== 'mini' && k.startsWith(bound)));
	if (f.medium !== 'film') {
		for (const k of LENGTHS) {
			const v = said[k] ?? limits?.[k] ?? (keeps(k) ? lasting?.[k] : undefined);
			if (v !== undefined) f[k] = v;
		}
		if (said.mini ?? (keeps('mini') ? lasting?.mini : undefined)) f.mini = true;
		const ended = said.ended ?? lasting?.ended;
		if (ended !== undefined) f.ended = ended;
	}
	if (against === 'max') f.maxRuntime = parseQuery(text).maxRuntime;
	if (limits?.maxRuntime) f.maxRuntime = Math.min(limits.maxRuntime, f.maxRuntime ?? Infinity);
	const atLeast = limits?.minRuntime ?? (keeps('minRuntime') ? lasting?.minRuntime : undefined);
	if (atLeast) f.minRuntime = atLeast;
	// "Under 90 minutes" is a film's length: every show would pass on the length of one episode.
	const kind: MediaScope =
		f.medium ??
		(similar ? 'all' : f.maxRuntime && !/\bepisodes?\b/i.test(rawText) ? 'film' : 'all');
	if (cast) f.names = cast.said;
	if (turn.more) f.more = true;
	if (turn.count) f.count = turn.count;
	// "More" is the same search read further, so what was shown is taken out at the end, not made a condition: as a condition
	// it changed the search itself (a list cut off before the removal, a rule dropped because few films were left).
	const further = f.more ? shown.length : 0;
	const opts: { kind: MediaScope } = { kind };
	const anySeries = bareSeries && !o.mode;
	const found = new Map<string, FilmSummary>();
	const reasons = new Map<string, string>();

	const where: SQL[] = [];
	/** Those of them that say what kind of title is wanted; the others only narrow it. */
	const sought: SQL[] = [];
	if (LENGTHS.some((k) => f[k]) || f.mini || f.ended !== undefined)
		where.push(
			sql`exists (select 1 from ${showDetails} d where d.film_id = ${films.id} and ${sql.join(
				[
					sql`true`,
					...(f.minSeasons ? [sql`d.seasons >= ${f.minSeasons}`] : []),
					...(f.maxSeasons ? [sql`d.seasons between 1 and ${f.maxSeasons}`] : []),
					...(f.maxEpisodes ? [sql`d.episodes between 1 and ${f.maxEpisodes}`] : []),
					...(f.minEpisodes ? [sql`d.episodes >= ${f.minEpisodes}`] : []),
					// A show whose episodes have no known length is judged by how many there are.
					...(f.maxTotal
						? [sql`coalesce(d.episodes * ${films.runtime} <= ${f.maxTotal}, true)`]
						: []),
					...(f.minTotal
						? [sql`coalesce(d.episodes * ${films.runtime} >= ${f.minTotal}, true)`]
						: []),
					...(f.mini ? [sql`d.mini`] : []),
					...(f.ended !== undefined ? [sql`d.ended = ${f.ended}`] : [])
				],
				sql` and `
			)})`
		);
	if (f.origin === 'PH') sought.push(sql`'Philippines' = any(${films.countries})`);
	if (f.origin === 'INTL') sought.push(sql`not ('Philippines' = any(${films.countries}))`);
	if (f.after !== null) where.push(sql`${films.year} > ${f.after}`);
	// The titles closest to anything are mostly recent, so an older era is judged among its own ("the 90s" need both ends).
	if (f.before !== null)
		sought.push(sql`${films.year} < ${f.before} and ${films.year} > ${f.after ?? 0}`);
	if (f.countries?.length)
		sought.push(
			sql`${films.countries} && array[${sql.join(
				f.countries.map((c) => sql`${c}`),
				sql`, `
			)}]::text[]`
		);
	if (f.languages?.length)
		sought.push(
			// Wikidata lists every language in a film's credits, so "Spanish" would also match an English film with a Spanish
			// scene: the language counts when it is the only one listed or the lead's first sentence names it.
			anyOf(
				f.languages.map(
					(l) =>
						sql`(${films.languages} = array[${l}]::text[] or ${aboutSays('\\m' + escapeRe(l) + '[- ]language|\\m' + escapeRe(l) + ' (?:film|movie)', 220)})`
				)
			)
		);
	if (f.maxRuntime) where.push(sql`${films.runtime} <= ${f.maxRuntime}`);
	if (f.minRuntime) where.push(sql`${films.runtime} >= ${f.minRuntime}`);
	if (cast)
		sought.push(
			cast.films.size ? sql`${films.id} in (${idList([...cast.films.keys()])})` : sql`false`
		);
	where.push(...exclusionWhere(f));
	// Horror that rules out the supernatural is held to TMDB's evidence (genres, keywords, overview) when TMDB is on; with too few
	// such films the label and lead checks alone decide (see retrieveCandidates).
	if (
		f.genres.includes('horror') &&
		f.excludeGenres?.includes('supernatural') &&
		tmdbEnabled() &&
		!o.looseConcepts
	)
		f.concepts = [...new Set([...(f.concepts ?? []), 'non_supernatural_horror'])];
	// "Horror without the supernatural": a film TMDB tags or describes as supernatural is out, on top of the label and lead checks
	// above. A film TMDB has not described is not removed by this (the lead check still has to clear it).
	if (f.excludeGenres?.includes('supernatural')) where.push(notSupernatural());
	// Evidence the request asks for. Each is a rule over TMDB data, never a word search over leads.
	// ("Like X" requests use them as a preference among the related films instead: the related pool is small.)
	if (!similar) for (const c of f.concepts ?? []) if (CONCEPTS[c]) where.push(CONCEPTS[c].has());
	if (f.release) where.push(RELEASE[f.release]());
	if (f.acclaimed) where.push(wellRated(500, 7));
	// Hidden gems: people who saw them liked them, but not many saw them.
	if (f.obscure)
		sought.push(
			sql`${hiddenGemScore} > 0`,
			sql`(films.release_date is null or films.release_date <= ${new Date(Date.now() - 365 * 86_400_000).toISOString().slice(0, 10)})`
		);
	// "Less violent": evidenced by an age rating and the absence of violence tags, or said to be unverified (see below).
	if (f.milder && !o.looseMilder) where.push(milder());
	where.push(...sought);
	/** What the viewer asked for, without the conditions every recommendation gets. */
	const stipulated = [...where];
	if (shown.length && !o.allowShown && !f.more)
		where.push(sql`${films.id} not in (${idList(shown)})`);
	// Recommendations skip what this viewer has watched (their own log only: the subquery is keyed by the session user),
	// unless they ask to see something again. Title, person and franchise lookups are not recommendations and keep it.
	const skipWatched = !!o.userId && (turn.unseen || !REWATCH.test(rawText));
	if (skipWatched)
		where.push(
			sql`not exists (select 1 from watch_events w where w.user_id = ${o.userId} and w.film_id = ${films.id})`
		);

	// Nobody can watch what is not out yet: only a request for coming titles, or for a later year, brings those.
	const outOnly = !f.release && (f.after ?? 0) < new Date().getFullYear();
	if (outOnly)
		where.push(
			sql`coalesce(${films.releaseDate}, make_date(${films.year}, 1, 1), current_date) <= current_date`
		);
	/** Conditions that hold for every request, so they say nothing about what this one asked for. */
	const standing = Number(skipWatched) + Number(outOnly);

	// A bare "recommend me something": short, no title, genre, place or length in it. The viewer's library decides, or the
	// answer says it cannot (below). Meaning-based search is skipped for it: such a sentence is close to no film in particular.
	const bare =
		!similar &&
		!cast &&
		!f.query &&
		!f.concepts?.length &&
		req.query.trim() === text.trim() &&
		text.trim().split(/\s+/).length <= 12 &&
		(PICK_FOR_ME.test(text) || !text.trim()) &&
		!/\b(?:ignore|instructions?|prompt|system)\b/i.test(text) &&
		!describe(f).length &&
		!(f.countries?.length || f.languages?.length || f.maxRuntime || f.excludeGenres?.length);

	const stems = (genre: string) => genreStems(genre).map(like);
	// The first sentence of the lead says what a film is ("a Filipino horror film") for the many that carry no genre label.
	const leadSays = (g: string) =>
		aboutSays('\\m(?:' + genreStems(g).map(escapeRe).join('|') + ')\\w*\\s+(?:film|movie)', 220);
	// A genre TMDB names is decided by TMDB's genres whenever it has described the film; labels and leads answer for the rest.
	const genrePreds = f.genres.map((g) => {
		const byLabel = anyOf([...stems(g), leadSays(g)]);
		if (TMDB_GENRE[g]) return tmdbGenreOr(TMDB_GENRE[g], byLabel);
		// "Sports", "monster": Wikidata labels films so, but most shows come from TMDB, which has these as keywords only.
		return anyOf([
			byLabel,
			sql`(${films.kind} = 'show' and ${anyOf(genreStems(g).map((st) => tmdbHas('keywords', st)))})`
		]);
	});
	const themePreds = (f.themes ?? []).flatMap((t) => genreStems(t).map(likeTheme));
	const meaningOf = async (said: string) =>
		o.semantic ? o.semantic(said).catch(() => null) : null;
	/** Titles that are about what the request describes, best first; empty when the catalog holds nothing like it. */
	const themed = async (said: string, limit: number): Promise<SemanticHit[]> => {
		const terms = themeTerms(said);
		const v = await meaningOf(plainTheme(said, f.genres));
		if (!v && !terms.length) return [];
		const hits = await semanticSearch(db, v, { ...opts, where, terms, limit: 60 + further });
		const top = Math.max(0, ...hits.map((h) => h.sim));
		const fits = hits.filter(
			(h) =>
				(h.words >= 0.4 && h.sim >= top - 0.14) || (!!v && h.sim >= Math.max(MIN_SIM, top - 0.05))
		);
		const best = fits[0]?.score ?? 0;
		return fits.filter((h) => h.score >= best - 0.17).slice(0, limit);
	};

	// ---- 1. "like X"
	let match: Match | null = null;
	let structured = false;
	if (anchor) {
		const a = anchor.film;
		// "Like X" with no word about the kind means more of what X is.
		if (!f.medium) opts.kind = a.kind;
		// "Like Fury Road, but newer": judged against the film named. The film itself is never its own recommendation.
		where.push(sql`${films.id} <> ${a.id}`);
		if (a.year && !kept && f.after === null && f.before === null) {
			if (/\b(?:newer|more recent|recent|latest|modern)\b/i.test(text))
				where.push(sql`${films.year} > ${a.year}`);
			else if (/\b(?:older|earlier|classic|vintage)\b/i.test(text))
				where.push(sql`${films.year} < ${a.year}`);
		}
		const ref = await loadReference(db, a.id);
		// What the request adds ("but funnier", "with a twist") leads the text, the story of the title follows.
		const v = await meaningOf(`${f.query ? `${plainTheme(f.query, f.genres)}. ` : ''}${ref.text}`);
		const closest = async (
			extra: SQL[]
		): Promise<{ film: FilmSummary; why: string; score: number }[]> => {
			if (v || ref.keywords.length) {
				const near = (where: SQL[], limit: number) =>
					semanticSearch(db, v, {
						...opts,
						where: [...where, ...extra],
						like: ref,
						terms: themeTerms(f.query ?? ''),
						limit
					});
				const [hits, closest] = await Promise.all([
					near(where, NEEDED + further),
					near(sought, CLOSEST)
				]);
				const bar = closest.length < CLOSEST ? -Infinity : closest[CLOSEST - 1].score;
				return hits
					.filter((h) => h.score >= bar && (v || h.shared.length))
					.map((h) => ({
						film: h.film,
						score: h.score,
						why: h.shared
							.filter((k) => !SPOILER.test(k))
							.slice(0, 2)
							.join(', ')
					}));
			}
			// Neither meaning nor keywords to go by: genre labels, people and franchise.
			const traits = await loadTraits(db, a.id);
			const pool = await loadPool(db, traits, [...where, ...extra], opts.kind);
			// Edges from other providers nudge the ranking: Trakt's a little, TMDB's (while it is on) a bit more.
			const edges = await db
				.select({ id: related.relatedId, source: related.source })
				.from(related)
				.where(
					and(eq(related.filmId, a.id), inArray(related.source, ['trakt', 'tmdb']), relatedUsable())
				);
			const boost = new Map<string, number>();
			for (const e of edges)
				boost.set(e.id, Math.max(boost.get(e.id) ?? 0, e.source === 'tmdb' ? 0.35 : 0.25));
			const byId = new Map(pool.map((x) => [x.s.id, x.s]));
			return rankSimilar(
				traits,
				pool.map((x) => x.t),
				{ limit: NEEDED + further, boost }
			).map((r) => ({ film: byId.get(r.id)!, why: describeLink(r), score: r.score }));
		};
		// "Like X but more of a love story": the genre asked for comes first, then the closest of any genre.
		const inGenre = genrePreds.length ? await closest([anyOf(genrePreds)]) : [];
		const list = [...inGenre.slice(0, 8 + further), ...(await closest([]))];
		// "With a twist, like X": tags are incomplete, so having one counts for a title and lacking one does not rule it out.
		const tagged = (f.concepts ?? []).flatMap((c) => (CONCEPTS[c] ? [CONCEPTS[c].has()] : []));
		if (tagged.length) {
			const bonus = await closest(tagged);
			const ids = new Set(bonus.map((x) => x.film.id));
			list.push(...bonus);
			const of = (x: (typeof list)[number]) => x.score + (ids.has(x.film.id) ? 0.06 : 0);
			list.sort((x, y) => of(y) - of(x));
		}
		for (const { film, why } of list) {
			if (found.has(film.id) || found.size >= NEEDED + further) continue;
			found.set(film.id, film);
			reasons.set(film.id, why ? `Like ${a.title}: ${why}` : `Related to ${a.title}`);
		}
		match = { kind: 'anchor', title: a.title };
		f.anchor = a.title;
		f.anchorId = a.id;
		structured = true;
	}

	// ---- 1b. "surprise me": any well-documented film inside the stated constraints, a different one each time
	if (!match && !similar && f.surprise) {
		const rows = await db
			.select(summaryCols)
			.from(films)
			.where(and(visible(opts), eq(films.tier, 'A'), ...where))
			.orderBy(sql`md5(${films.id} || ${o.seed ?? ''})`)
			.limit(NEEDED * 2 + further);
		for (const r of rows) {
			found.set(r.id, toSummary(r));
			reasons.set(r.id, 'A wildcard from the catalog');
		}
		if (rows.length) {
			match = { kind: 'surprise' };
			structured = true;
		}
	}

	// ---- 2. franchise: the loaded franchise data first (sourced orders), then the plain series links
	if (!match && !similar) {
		// "Only the funny ones", after a franchise: still about it.
		const still = !reset && (turn.more || turn.unseen || refining) && o.intent?.query;
		const nf =
			(await namedFranchise(db, text, req.query)) ??
			(still ? await namedFranchise(db, still, still) : null);
		const picks = (kind?: MediaScope) =>
			nf &&
			franchisePicks(
				db,
				nf.slug,
				text,
				opts,
				{ userId: o.userId },
				nf.continuity,
				stipulated.length || genrePreds.length ? 500 : further,
				kind
			).then(async (p) => {
				if (!p?.films.length) return p;
				// "Star Wars" is not a request for war films, nor "The Dark Knight" for ones about knights.
				const name = `${nf.name} ${p.name}`;
				const inName = parseQuery(name).genres;
				const genres = genrePreds.filter(
					(_, i) => !inName.includes(f.genres[i]) && !hasPhrase(name, f.genres[i])
				);
				const limits = [...stipulated, ...(genres.length ? [anyOf(genres)] : [])];
				// A genre, a date or somebody in it: only the titles that fit, in the franchise's order.
				const fit = await db
					.select({ id: films.id })
					.from(films)
					.where(and(sql`${films.id} in (${idList(p.films.map((x) => x.film.id))})`, ...limits));
				const ids = new Set(fit.map((x) => x.id));
				p.films = p.films.filter((x) => ids.has(x.film.id)).slice(0, NEEDED + further);
				// None does: say so, rather than answer with titles from elsewhere.
				if (!ids.size) match = { kind: 'franchise', name: p.name };
				return p;
			});
		let fp = await picks(f.medium);
		// "The X series" is also how people say a run of films: with no show in it, the films are what was meant.
		if (anySeries && !fp?.films.length) {
			fp = await picks();
			if (fp?.films.length) opts.kind = 'all';
		}
		if (fp?.films.length) {
			for (const x of fp.films) {
				found.set(x.film.id, x.film);
				reasons.set(x.film.id, x.reason);
			}
			notes.push(...fp.notes);
			match = { kind: 'franchise', name: fp.name };
			structured = true;
		}
	}
	if (!match && !similar) {
		const named = await namedSeries(db, text, req.query);
		if (named.length) {
			const rows = await db
				.select(summaryCols)
				.from(films)
				.where(
					and(
						visible(anySeries ? { kind: 'all' } : opts),
						sql`exists (select 1 from ${seriesMembers} where ${seriesMembers.filmId} = ${films.id} and ${seriesMembers.seriesId} in (${idList(named.map((n) => n.id))}))`,
						...where
					)
				)
				.orderBy(asc(films.year), asc(films.id))
				.limit(MAX_CANDIDATES + further);
			if (rows.length) {
				// The base series ("X Universe") is the shortest name; its phases and sub-series extend it.
				const base = [...named].sort((x, y) => x.name.length - y.name.length)[0];
				const name = base.name.replace(/^list of /i, '');
				for (const r of rows) {
					found.set(r.id, toSummary(r));
					reasons.set(r.id, `Part of ${name}`);
				}
				if (anySeries) opts.kind = 'all';
				match = { kind: 'franchise', name };
				structured = true;
			}
		}
	}

	// "Marvel movies with X", and X is in none: not a reason to offer X's other titles.
	if (!match && cast && (await namedFranchise(db, text, req.query))) match = personMatch(cast);

	// ---- 3. genre, origin, era
	if (!match && !similar) {
		if (f.genres.length) where.unshift(anyOf(genrePreds));
		else if (themePreds.length) where.unshift(anyOf(themePreds)); // "coming-of-age films": a theme alone is still a filter
		// The watched filter alone is not a request for anything: only the viewer's own words make this a listing. "Good TV shows"
		// is one too, unless it is a title ("The Morning Show").
		const sameTitle = (s: FilmSummary) =>
			[s.title, s.titleOriginal].some((t) => t && likeness(req.query, t) >= SAME_TITLE);
		const onlyKind = where.length <= standing && kind === 'show' && !bare;
		const isTitle =
			onlyKind &&
			(await searchFilms(db, rawText, { kind: 'all', limit: 5 })).some(
				(s) => sameTitle(s) || likeness(rawText, s.title) >= SAME_TITLE
			);
		if (isTitle) opts.kind = 'all';
		const named =
			onlyKind && (isTitle || namesSomething(text.replace(/\b(?:TV|Shows?|Series)\b/g, '')));
		if (where.length > standing || (onlyKind && !named)) {
			const rank = sql`(${sql.join(
				[...genrePreds, ...themePreds].map((p) => sql`(case when ${p} then 1 else 0 end)`),
				sql` + `
			)})`;
			// Among equal matches a film whose labels are mostly the requested genre beats one that merely carries it among many
			// (Wikidata genre lists are long and uneven).
			const purity = sql`(${rank})::float / greatest(cardinality(${films.genres}), 1)`;
			// Without a named language or country, films originally in English lead (others are never left out).
			const prefersEnglish = !(f.countries?.length || f.languages?.length || f.origin);
			const listing = async () =>
				(
					await db
						.select(summaryCols)
						.from(films)
						.where(and(visible(opts), ...where))
						.orderBy(
							...(genrePreds.length ? [desc(rank)] : []),
							// Co-productions list many countries: a film wholly from the requested one comes first.
							...(f.countries?.length || f.origin === 'PH'
								? [asc(sql`cardinality(${films.countries})`)]
								: []),
							...(f.obscure ? [desc(hiddenGemScore)] : []),
							// Relevance (how many requested genres) first, then how well established and liked the film is. Purity only
							// breaks near-ties: it used to come first, which put obscure one-label films above established ones.
							desc(
								genrePreds.length
									? sql`${qualityScore} + 0.08 * ${purity} + ${prefersEnglish ? englishBoost : sql`0`}`
									: sql`${qualityScore} + ${prefersEnglish ? englishBoost : sql`0`}`
							),
							desc(NOTABLE),
							posterFirst,
							asc(films.id)
						)
						.limit(MAX_CANDIDATES + further)
				).map(toSummary);
			// What the viewer described ("father and son", "set in Paris") decides which of these are offered: a genre alone is no answer to it.
			const about = f.query ? (await themed(f.query, NEEDED + further)).map((h) => h.film) : [];
			// A topic that no title is about is said to be missing; a looser description falls back to the genre, and says so.
			const rows = about.length || (f.query && topicWords(text).length) ? about : await listing();
			if (f.query && !about.length && rows.length) notes.push({ kind: 'nearest' });
			// A description with no genre or era beside it, or a concept ("mind-bending"), is what these were chosen by.
			if ((about.length || f.concepts?.length) && rows.length && !describe(f).length)
				match = { kind: 'described' };
			// The reason shown is the catalog's own labels that matched, never model prose (which can invent plot).
			const wanted = [...f.genres, ...(f.themes ?? [])].flatMap(genreStems);
			// "Romantic comedy": when enough films carry every requested genre, films with only one of them are left out.
			const every = rows.filter((r) =>
				f.genres.every((g) =>
					genreStems(g).some((st) => r.genres.some((x) => x.toLowerCase().includes(st)))
				)
			);
			for (const r of f.genres.length >= 2 && every.length >= 3 ? every : rows) {
				found.set(r.id, r);
				const hit = r.genres.filter((g) => wanted.some((st) => g.toLowerCase().includes(st)));
				if (hit.length) reasons.set(r.id, `Genres: ${hit.slice(0, 3).join(', ')}`);
			}
			// A title that holds a genre word ("Scary Movie") may be tier B, which only title search reaches. Such a hit is kept
			// only if it still has the requested genre and date.
			const extras: FilmSummary[] = [];
			if (f.genres.length && !f.origin && !about.length && !cast)
				for (const s of await searchFilms(db, req.query, {
					...opts,
					forRecommendation: true,
					limit: MAX_CANDIDATES + further
				})) {
					const genreOk = s.genres.some((g) =>
						f.genres.some((w) => genreStems(w).some((st) => g.toLowerCase().includes(st)))
					);
					const yearOk =
						(f.after === null || (s.year !== null && s.year > f.after)) &&
						(f.before === null || (s.year !== null && s.year < f.before));
					if (found.size < MAX_CANDIDATES + further && genreOk && yearOk && !found.has(s.id))
						extras.push(s);
				}
			// Titles are matched on words only: the request's exclusions are checked for them like for every other film.
			if (extras.length) {
				const okIds = new Set(
					(
						await db
							.select({ id: films.id })
							.from(films)
							.where(
								and(
									inArray(
										films.id,
										extras.map((e) => e.id)
									),
									...exclusionWhere(f)
								)
							)
					).map((r) => r.id)
				);
				for (const s of extras)
					if (okIds.has(s.id) && found.size < MAX_CANDIDATES + further) found.set(s.id, s);
			}
			structured = true;
		} else {
			// Title or person search reaches tier A and B; a name that is not in the catalog is looked up once.
			let hits = await searchFilms(db, req.query, {
				...opts,
				forRecommendation: true,
				limit: MAX_CANDIDATES + further
			});
			const known = sameTitle;
			// Chat is not a title: only a short, question-free text is worth a lookup, which costs a daily quota unit.
			const titleLike =
				req.query.length >= 2 &&
				req.query.length <= 60 &&
				req.query.split(/\s+/).length <= 5 &&
				!/[?!]/.test(text);
			if (!hits.some(known) && o.lookup && titleLike && opts.kind !== 'show') {
				const r = await o.lookup(req.query);
				if (r.status === 'imported') {
					hits = await searchFilms(db, req.query, {
						...opts,
						forRecommendation: true,
						limit: MAX_CANDIDATES + further
					});
					const top = hits.find((s) => r.ids.includes(s.id));
					if (top) notes.push({ kind: 'imported', title: top.title });
				} else if (r.status === 'denied' && r.reason !== 'recent_miss' && r.reason !== 'disabled')
					notes.push({ kind: 'lookup_limited' });
			}
			// A description rather than a title ("slow burn, atmospheric"): rank by meaning, inside the stated constraints.
			if (!bare && !hits.some(known) && !namesSomething(text)) {
				const about = await themed(f.query ?? text, NEEDED + further);
				if (about.length) {
					hits = about.map((h) => h.film);
					for (const { film } of about) reasons.set(film.id, 'Close to what you described');
					match = { kind: 'described' };
					structured = true;
				}
			}
			// The title exists, but as the other kind: "Breaking Bad" while Movies is on.
			if (o.mode && !structured && !hits.some(known)) {
				const elsewhere = await searchFilms(db, req.query, { kind: other, limit: 3 });
				const hit = elsewhere.find((s) => likeness(req.query, s.title) >= 0.95);
				if (hit) return conflict(o, other, hit.title);
			}
			for (const s of hits) found.set(s.id, s);
		}
	}

	let personal: Retrieved['personal'];
	if (bare && !structured) {
		const mine = o.userId
			? (await getForYou(db, o.userId, { limit: NEEDED + shown.length, kind })).filter(
					(i) => f.more || !shown.includes(i.film.id)
				)
			: [];
		if (mine.length) {
			found.clear();
			reasons.clear();
			for (const i of mine.slice(0, NEEDED + further)) {
				found.set(i.film.id, i.film);
				reasons.set(i.film.id, i.reason);
			}
			match = { kind: 'personal' };
			structured = true;
			personal = 'library';
		} else {
			notes.push({ kind: 'not_personal', signedIn: !!o.userId });
			// The most documented films in the catalog (the same notability measure as the shelves), minus anything already
			// shown or watched: general, and said to be.
			const rows = await db
				.select(summaryCols)
				.from(films)
				.where(and(visible(opts), ...where))
				.orderBy(
					desc(sql`${qualityScore} + ${englishBoost}`),
					desc(NOTABLE),
					posterFirst,
					asc(films.id)
				)
				.limit(NEEDED + further);
			if (rows.length) {
				found.clear();
				reasons.clear();
				for (const r of rows) {
					found.set(r.id, toSummary(r));
					reasons.set(r.id, 'Widely documented in the catalog');
				}
				match = { kind: 'general' };
				structured = true;
				if (skipWatched && (await hasWatched(db, o.userId!))) personal = 'watched';
			}
		}
	} else if (skipWatched && structured && (await hasWatched(db, o.userId!))) personal = 'watched';

	if (cast) {
		notes.push(...cast.notes);
		for (const id of found.keys()) if (cast.films.has(id)) reasons.set(id, cast.films.get(id)!);
		// The best-known bearer of the name first, each group in the order it was found.
		const last = [...found].filter(([id]) => cast.others.has(id));
		for (const [id, film] of last) {
			found.delete(id);
			found.set(id, film);
		}
		const shared = cast.known.find((e) => last.some(([id]) => e.others.has(id)));
		if (shared) notes.push({ kind: 'shared_name', name: shared.name, main: shared.clear });
		if (!anchor) match = personMatch(cast);
		structured = true;
	}
	const matched = found.size;
	// What the model read for this very request and left out is not brought back by "show more". Taken out here, not in the search,
	// so the bar for a match stays where the best titles set it.
	if (f.more && o.intent?.skip?.length) {
		f.skip = o.intent.skip;
		for (const id of f.skip) found.delete(id);
	}
	if (!o.allowShown) for (const id of shown) found.delete(id); // title and anchor paths do not carry the SQL filter
	const ids = [...found.keys()];
	const dirs = new Map<string, string[]>();
	if (ids.length) {
		const rows = await db
			.select({ filmId: credits.filmId, name: people.name, role: credits.role })
			.from(credits)
			.innerJoin(people, eq(people.id, credits.personId))
			.where(and(inArray(credits.filmId, ids), inArray(credits.role, ['director', 'writer'])))
			.orderBy(asc(credits.filmId), asc(people.name));
		// A film is by its directors, a show by its creators (stored as writers).
		for (const r of rows)
			if ((r.role === 'writer') === (found.get(r.filmId)?.kind === 'show'))
				dirs.set(r.filmId, [...(dirs.get(r.filmId) ?? []), r.name]);
	}
	const about = new Map<string, string>();
	if (ids.length) {
		const rows = await db
			.select({ id: aboutTable().filmId, lead: sql<string>`left(lead, 500)` })
			.from(aboutTable())
			.where(inArray(aboutTable().filmId, ids));
		// A film can have several rows (Wikipedia lead, TMDB text). The descriptive "is a ..." phrase wins; otherwise the first text.
		const rank = new Map<string, number>();
		for (const r of rows) {
			// "Title (1999) is a ..." -> "a ...": the title is already in the row.
			const m = / (?:is|was) (?:an?|the) /.exec(r.lead ?? '');
			const t = (m ? r.lead.slice(m.index + 4) : (r.lead ?? ''))
				.replace(/\s*\([^)]*\)/g, '')
				.trim();
			const score = m ? 2 : 1;
			if (t.length >= 20 && score > (rank.get(r.id) ?? 0)) {
				about.set(r.id, t.slice(0, 170));
				rank.set(r.id, score);
			}
		}
	}
	const themes = new Map<string, string[]>();
	if (ids.length && tmdbEnabled())
		for (const r of await db
			.select({ id: filmTmdb.filmId, keywords: filmTmdb.keywords })
			.from(filmTmdb)
			.where(inArray(filmTmdb.filmId, ids)))
			themes.set(
				r.id,
				(r.keywords ?? [])
					.filter((k) => !SPOILER.test(k) && !/stinger|^based on/i.test(k))
					.slice(0, 7)
			);
	let candidates = [...found.values()].map((s): Candidate => ({
		id: s.id,
		kind: s.kind,
		...(s.seasons ? { seasons: s.seasons } : {}),
		...(s.mini ? { mini: true } : {}),
		title: s.title,
		altTitles: s.titleOriginal ? [s.titleOriginal] : [],
		year: s.year,
		genres: s.genres,
		directors: dirs.get(s.id) ?? [],
		...(about.has(s.id) ? { about: about.get(s.id) } : {}),
		...(themes.get(s.id)?.length ? { themes: themes.get(s.id) } : {}),
		...(s.rating ? { rating: { score: s.rating.score, votes: s.rating.votes } } : {})
	}));
	// The line under each pick: what matched, from evidence, then the provider's score. The model never writes it.
	// A claim is made for a film only if that film passes the rule: films also arrive through the franchise, person, title and
	// "similar" paths, which do not apply the request's rules, so each id is checked against them here.
	const wantMilder = !!f.milder && !o.looseMilder;
	const wantConcepts = similar ? [] : (f.concepts ?? []).filter((c) => CONCEPTS[c]);
	const wantNoSuper = !!f.excludeGenres?.includes('supernatural') && tmdbEnabled();
	const passes = new Map<string, { milder: boolean; noSuper: boolean; concepts: string[] }>();
	if (found.size && (wantMilder || wantNoSuper || wantConcepts.length)) {
		const checked = await db
			.select({
				id: films.id,
				milder: wantMilder ? sql<boolean>`${milder()}` : sql<boolean>`false`,
				noSuper: wantNoSuper
					? sql<boolean>`(${described} and ${notSupernatural()})`
					: sql<boolean>`false`,
				concepts: sql<string[]>`array_remove(array[${sql.join(
					wantConcepts.map((c) => sql`case when ${CONCEPTS[c].has()} then ${c} end`),
					sql`, `
				)}]::text[], null)`
			})
			.from(films)
			.where(inArray(films.id, [...found.keys()]));
		for (const r of checked) passes.set(r.id, r);
	}
	for (const s of found.values()) {
		const p = passes.get(s.id);
		reasons.set(
			s.id,
			evidenceReason(s, {
				basis: reasons.get(s.id),
				concepts: p?.concepts ?? [],
				milder: !!p?.milder,
				noSupernatural: !!p?.noSuper
			})
		);
	}
	// What may be said about the whole list (to the model, which writes one reply for all of it): only what every film passed.
	const every = (pick: (p: { milder: boolean; noSuper: boolean; concepts: string[] }) => boolean) =>
		found.size > 0 && [...found.keys()].every((id) => !!passes.get(id) && pick(passes.get(id)!));
	const verified: Verified = {
		origin: !!(f.countries?.length || f.languages?.length || f.origin),
		length: !!(f.maxRuntime || f.maxSeasons || f.maxEpisodes || f.mini),
		ended: f.ended === true,
		...(cast ? { names: cast.label } : {}),
		milder: wantMilder && every((p) => p.milder),
		noSupernatural: wantNoSuper && every((p) => p.noSuper),
		twist: wantConcepts.includes('plot_twist') && every((p) => p.concepts.includes('plot_twist'))
	};
	const hit = (t: string) => t.length >= 2 && hasPhrase(req.query, t);
	match ??= structured
		? { kind: 'filter', terms: describe(f) }
		: candidates.some((c) => [c.title, ...c.altTitles, ...c.directors].some(hit))
			? { kind: 'title' }
			: { kind: 'loose' };
	if (match.kind === 'loose') {
		// Nothing was understood, so the fuzzy hits are offered as "well-regarded films": only rated (tier A) ones are.
		candidates = candidates.filter((c) => found.get(c.id)?.tier === 'A');
		for (const [id, s] of found) if (s.tier !== 'A') found.delete(id);
	}
	if (similar && !anchor) match = { kind: 'missing', title: req.query.slice(0, 80) };
	if (!o.userId && turn.unseen) notes.push({ kind: 'watched_signin' });
	const ruledOut = [...(f.excludeGenres ?? []), ...(f.excludeTerms ?? [])];
	if (ruledOut.length && structured && candidates.length < 4)
		notes.push({ kind: 'few_verified', count: candidates.length, ruledOut });
	return {
		intent: f,
		candidates,
		matched,
		films: found,
		structured,
		match,
		reasons,
		verified,
		notes,
		...(personal ? { personal } : {})
	};
}
