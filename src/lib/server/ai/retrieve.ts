// Candidate retrieval for the companion: only films that exist in the catalog, from Wikidata-sourced columns.
// Candidate is built field by field from `films` and `credits`; YouTube data never enters here. Trakt contributes only
// ids of its `related` edges, as a small ranking boost (no Trakt text is read, shown or sent to a model).
//
// Three ways in, tried in this order:
//   1. "like X": X is found in the catalog (under a typo too) or imported from Wikidata on demand, then the closest
//      films are ranked from verified genres, director, cast and franchise (reco/similar.ts).
//   2. A franchise named in the request (an acronym or words of a stored series name).
//   3. Genre, origin and era words (reco/parse.ts), ranked by how documented the film is.
import { and, asc, desc, eq, inArray, ne, sql, type SQL } from 'drizzle-orm';
import { searchAll, searchFilms } from '../catalog';
import { hybridScore, MIN_SIM, semanticSearch, type QueryEmbedder } from '../catalog/semantic';
import {
	displayTitle,
	posterFirst,
	relatedUsable,
	summaryCols,
	toSummary,
	visible
} from '../catalog/common';
import { tmdbEnabled } from '../providers';
import { credits, films, people, related, series, seriesMembers, showDetails } from '../db/schema';
import { aboutFrom, aboutTable, tmdbHas } from './about';
import type { Db } from '../db/types';
import { franchisePicks, namedFranchise, type FranchiseNote } from '../franchise/companion';
import { getForYou } from '../personal/recommend';
import type { LookupResult } from '../ingest/ondemand';
import { editDistance, titleRequest } from '../reco/cues';
import {
	genreStems,
	MILDER,
	NEW_TOPIC,
	parseQuery,
	TAGALOG_FUNCTION_WORDS,
	type Filter
} from '../reco/parse';
import { readMedium } from '../reco/medium';
import { readTurn } from '../reco/turn';
import {
	CONCEPTS,
	RELEASE,
	TMDB_GENRE,
	described,
	milder,
	notSupernatural,
	tmdbGenreOr,
	wellRated
} from '../discover/concepts';
import { evidenceReason } from '../reco/reason';
import { englishBoost, hiddenGemScore, qualityScore } from '../catalog/quality';
import { CONCEPT_SCAN, CONCEPT_WORDS, EVIDENCE, extractExclusions } from '../reco/exclusions';
import { describeLink, genreWords, rankSimilar, type Traits } from '../reco/similar';
import type { FilmSummary, MediaScope } from '../../types';
import { MAX_CANDIDATES, type Candidate, type Match } from './companion';

export interface RetrieveOptions {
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
	/** Do not require the request's unrecognised content words. Set by the retry below, never by a caller. */
	relaxed?: boolean;
	/** The signed-in viewer, so "what should I watch next" can read their watched log. Never sent to a model. */
	userId?: string;
}

/** Things the viewer should be told about how the answer was made. Rendered in their language by the handler. */
export type Note =
	| { kind: 'imported'; title: string }
	| { kind: 'corrected'; from: string; to: string }
	| { kind: 'lookup_limited' }
	/** Words of the request that a genre, place or date listing could not use (a city, a plot theme). */
	| { kind: 'unmatched'; words: string[] }
	| FranchiseNote
	/** A request for "something to watch" that could not be personal: not signed in, or too little in the library. */
	| { kind: 'not_personal'; signedIn: boolean }
	/** Fewer films than a full answer passed what the viewer ruled out; the rest lack the labels to prove it. */
	| { kind: 'few_verified'; count: number; ruledOut: string[] }
	/** "Leave out what I have watched" from a viewer who is not signed in: there is no log to read. */
	| { kind: 'watched_signin' }
	/** "Less violent" could not be checked against age ratings and tags for enough films, so the answer must not claim it. */
	| { kind: 'milder_unverified' };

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
	verified: { milder: boolean; noSupernatural: boolean; twist: boolean };
	notes: Note[];
	/** What this turn understood the request to be, to carry into the next one. */
	intent: Filter;
	/** How this answer used the viewer's own library, so the reply can say so: never set for a signed-out viewer. */
	personal?: 'library' | 'watched';
	/** Unrecognised content words were required of every film (retried without them when that left too few). */
	strict?: boolean;
}

/** The part of a sentence that names a film: a quoted span, else what follows "similar to" and friends. */
export function titleQuery(text: string): { query: string; similar: boolean } {
	const { query, similar } = titleRequest(text);
	return { query, similar };
}

const NEEDED = 12;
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
const PERSON_FILLER = new Set(
	'movie movies film films show shows series tv something anything good best some any a an the by with from starring featuring directed stars star show watch see me please pls'.split(
		' '
	)
);
/**
 * A person named inside a request ("movies directed by X", "something with X", "X westerns"). Bare names are already
 * handled by title and person search; this is for names with other words around them. A candidate counts only when the
 * catalog's own people table has that name (two words or more, 0.9 alike), so ordinary phrases never become people.
 */
async function namedPerson(db: Db, text: string): Promise<{ id: string; name: string } | null> {
	const tails = (words: string[]) => [words, words.slice(0, -1)].filter((w) => w.length >= 2);
	const spans: string[][] = [];
	for (const m of text.matchAll(
		/\b(?:directed by|starring|featuring|stars|with|by|from|ni|ng)\s+([\p{L}][\p{L}.'-]*(?:\s+[\p{L}][\p{L}.'-]*){1,3})/giu
	))
		spans.push(...tails(m[1].split(/\s+/)));
	for (const m of text.matchAll(/\p{Lu}[\p{L}.'-]+(?:\s+\p{Lu}[\p{L}.'-]+){1,3}/gu))
		spans.push(...tails(m[0].split(/\s+/)));
	const rest = norm(text)
		.split(' ')
		.filter((w) => w && !PERSON_FILLER.has(w));
	if (rest.length >= 2 && rest.length <= 4) spans.push(rest);
	const seen = new Set<string>();
	const all = norm(text);
	for (const words of spans) {
		const name = words.join(' ');
		const key = norm(name);
		// A bare name is the whole message: title and person search already serve it.
		if (seen.has(key) || key === all) continue;
		seen.add(key);
		if (seen.size > 4) break;
		const r = await searchAll(db, name, { limit: 1 });
		const hit = r.people.find((p) => likeness(name, p.name) >= 0.9);
		if (hit) return { id: hit.id, name: hit.name };
	}
	return null;
}
/** "But less violent", "without gore": words the viewer wants less of are never something to look for. */
const dropNegated = (t: string) =>
	t.replace(
		/\b(?:a (?:bit|little) |slightly )?(?:less|fewer|not (?:too |so |very )?|no|non|nothing|without|minus|avoid)\s+\w+(?:\s+(?:or|and)\s+\w+)*/gi,
		' '
	);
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

/** Years and runtimes of films already shown, so "newer" and "shorter" have something to be relative to. */
async function shownFacts(db: Db, ids: string[]) {
	if (!ids.length) return { years: [] as number[], runtimes: [] as number[] };
	const rows = await db
		.select({ year: films.year, runtime: films.runtime, kind: films.kind })
		.from(films)
		.where(inArray(films.id, ids.slice(-12)));
	return {
		years: rows.flatMap((r) => (r.year === null ? [] : [r.year])),
		// A show's runtime is one episode, which no film should be measured against.
		runtimes: rows.flatMap((r) => (r.runtime === null || r.kind === 'show' ? [] : [r.runtime]))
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
			(i > 0 || !OPENERS.has(w.toLowerCase().replace(/'/g, '')))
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
			out.push(
				sql`not exists (select 1 from ${aboutFrom()} where film_id = ${films.id} and left(lead, 220) ~* ${'\\m(' + genreStems(g).map(escapeRe).join('|') + ')'})`
			);
		const words = CONCEPT_WORDS[g];
		if (words) {
			const re = '\\m(' + [...words, ...(CONCEPT_SCAN[g] ?? [])].join('|') + ')';
			// Titles and the Wikipedia lead say what the labels leave out ("a trio of witches"). A film with no lead has nothing
			// that could clear it, so it is not offered: unknown is not a pass.
			out.push(sql`${films.searchText} !~ ${re}`);
			out.push(sql`exists (select 1 from ${aboutFrom()} where film_id = ${films.id})`);
			out.push(
				sql`not exists (select 1 from ${aboutFrom()} where film_id = ${films.id} and lead ~* ${re})`
			);
		}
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
		out.push(
			sql`not exists (select 1 from ${aboutFrom()} where film_id = ${films.id} and lead ~* ${'\\m' + t.replace(/[^a-z0-9' -]/g, '')})`
		);
	}
	if (out.length)
		for (const g of f.genres)
			if (EVIDENCE[g])
				out.push(
					anyOf([
						...EVIDENCE[g].map(like),
						sql`exists (select 1 from ${aboutFrom()} where film_id = ${films.id} and lead ~* ${'\\m(' + g + '|' + EVIDENCE[g].join('|') + ')'})`
					])
				);
	return out;
}
const WATCHED_ASK =
	/\b(?:exclude|skip|without|not|hide|ignore|leave out|except)\b[^.!?]*\b(?:watched|seen)\b|hindi ko pa napanood/i;
const PRONOUN = /^(that|this|it|them|those|these|the same|same)\b/i;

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
	// Strict first (every unrecognised content word must hold), then without them when that leaves too few films.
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
		first.matched < 3 &&
		!o.relaxed &&
		(first.strict || (o.semantic && topicWords(text).length))
	) {
		const loose = await retrieveOnce(db, text, { ...o, relaxed: true });
		if (loose.matched > first.matched) first = loose;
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

async function retrieveOnce(db: Db, rawText: string, o: RetrieveOptions): Promise<Retrieved> {
	// Instructions to the assistant ("more", "don't repeat", "five more") and evidence concepts ("plot twist") are read first
	// and taken out of the words that search the catalog, so they can never become a title, a term to exclude or a topic.
	const said = readMedium(rawText);
	const turn = readTurn(said.text);
	// "Psychological thrillers like X": with the concept phrase taken out only "like X" is left, which is still a request for films like X.
	const text =
		turn.concepts.length && /^(?:like|similar to)\b/i.test(turn.text)
			? `movies ${turn.text}`
			: turn.text;
	let req = titleRequest(text);
	// "Something similar but shorter": the film the last answer was built around is the one to be similar to.
	const lastAnchor = o.intent?.anchor;
	if (
		lastAnchor &&
		(!req.similar || !req.query.trim() || PRONOUN.test(req.query)) &&
		/\bsimilar\b|\blike (?:that|it|this)\b/i.test(text)
	)
		req = titleRequest(`like ${lastAnchor}`);
	// "something like that, but newer": "that" is the film the previous message named.
	if (req.similar && PRONOUN.test(req.query) && o.previousText) {
		const before = titleRequest(o.previousText);
		if (before.similar) req = { ...req, variants: before.variants, query: before.query };
	}
	const shown = o.shown ?? [];
	const facts = await shownFacts(db, shown);
	// "Less violent" is applied as a rule, so its words are not left over as something the catalog could not match.
	const spoken = norm(text).replace(new RegExp(MILDER.source, 'g'), ' ');
	const lastYears = o.lastYears?.length ? o.lastYears : facts.years;
	const prev = o.intent ?? (o.previousText && !req.similar ? parseQuery(o.previousText) : {});
	const f = parseQuery(text, {
		...(req.similar ? {} : prev),
		lastYears,
		lastRuntimes: facts.runtimes
	});
	// Words the vocabulary does not know but the catalog's own genre labels do ("boxing", "western", "courtroom").
	if (!req.similar)
		f.genres = [
			...f.genres,
			...(await catalogGenreWords(db, extractExclusions(text).rest, f.genres))
		];
	// The turn's own words win; otherwise what the last answer was about carries over, unless this one names a new genre.
	const newGenre = f.genres.some((g) => !(o.intent?.genres ?? []).includes(g));
	const carry = <K extends 'concepts' | 'obscure' | 'acclaimed' | 'release'>(k: K) =>
		newGenre || NEW_TOPIC.test(rawText) ? undefined : o.intent?.[k];
	f.concepts = turn.concepts.length ? turn.concepts : (carry('concepts') ?? []);
	f.obscure = turn.obscure || (!!carry('obscure') && !turn.acclaimed);
	f.acclaimed = turn.acclaimed || (!!carry('acclaimed') && !turn.obscure);
	f.release = turn.release ?? carry('release') ?? undefined;
	// Films, shows or both: said now, else as before in this conversation. A change of kind drops the limits only shows have.
	const before = NEW_TOPIC.test(rawText) ? undefined : o.intent;
	f.medium =
		said.medium ??
		before?.medium ??
		(NEW_TOPIC.test(rawText) || !o.previousText ? undefined : readMedium(o.previousText).medium);
	if (f.medium !== 'film')
		for (const k of ['minSeasons', 'maxSeasons', 'maxEpisodes', 'mini', 'ended'] as const) {
			const now = Object.values({ ...said, text: undefined, medium: undefined }).some(
				(v) => v !== undefined
			);
			const v = now ? said[k] : newGenre ? undefined : before?.[k];
			if (v !== undefined) Object.assign(f, { [k]: v });
		}
	// "Under 90 minutes" is a film's length: every show would pass on the length of one episode.
	const kind: MediaScope =
		f.medium ??
		(req.similar ? 'all' : f.maxRuntime && !/\bepisodes?\b/i.test(rawText) ? 'film' : 'all');
	// "Horror without the supernatural" is a claim about the film, so it is checked against TMDB keywords and plot text.
	if (turn.more) f.more = true;
	if (turn.count) f.count = turn.count;
	// "More" is the same search read further, so what was shown is taken out at the end, not made a condition: as a condition
	// it changed the search itself (a list cut off before the removal, a rule dropped because few films were left).
	const further = f.more ? shown.length : 0;
	const opts: { kind: MediaScope } = { kind };
	const anySeries =
		said.medium === 'show' &&
		/\bseries\b/i.test(rawText) &&
		!/\b(?:tv|television|shows?|episodes?|seasons?|mini-?series|limited)\b/i.test(rawText);
	const found = new Map<string, FilmSummary>();
	const reasons = new Map<string, string>();
	const notes: Note[] = [];

	const where: SQL[] = [];
	// Required only when listing by genre: a named person's or franchise's films do not need to say the words.
	const strictWhere: SQL[] = [];
	if (f.minSeasons || f.maxSeasons || f.maxEpisodes || f.mini || f.ended !== undefined)
		where.push(
			sql`exists (select 1 from ${showDetails} d where d.film_id = ${films.id} and ${sql.join(
				[
					sql`true`,
					...(f.minSeasons ? [sql`d.seasons >= ${f.minSeasons}`] : []),
					...(f.maxSeasons ? [sql`d.seasons between 1 and ${f.maxSeasons}`] : []),
					...(f.maxEpisodes ? [sql`d.episodes between 1 and ${f.maxEpisodes}`] : []),
					...(f.mini ? [sql`d.mini`] : []),
					...(f.ended !== undefined ? [sql`d.ended = ${f.ended}`] : [])
				],
				sql` and `
			)})`
		);
	if (f.origin === 'PH') where.push(sql`'Philippines' = any(${films.countries})`);
	if (f.origin === 'INTL') where.push(sql`not ('Philippines' = any(${films.countries}))`);
	if (f.after !== null) where.push(sql`${films.year} > ${f.after}`);
	if (f.before !== null) where.push(sql`${films.year} < ${f.before}`);
	if (f.countries?.length)
		where.push(
			sql`${films.countries} && array[${sql.join(
				f.countries.map((c) => sql`${c}`),
				sql`, `
			)}]::text[]`
		);
	if (f.languages?.length)
		where.push(
			// Wikidata lists every language in a film's credits, so "Spanish" would also match an English film with a Spanish
			// scene: the language counts when it is the only one listed or the lead's first sentence names it.
			anyOf(
				f.languages.map(
					(l) =>
						sql`(${films.languages} = array[${l}]::text[] or exists (select 1 from ${aboutFrom()} where film_id = ${films.id} and left(lead, 220) ~* ${'\\m' + escapeRe(l) + '[- ]language|\\m' + escapeRe(l) + ' (?:film|movie)'}))`
				)
			)
		);
	if (f.maxRuntime) where.push(sql`${films.runtime} <= ${f.maxRuntime}`);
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
	if (!req.similar)
		for (const c of f.concepts ?? []) if (CONCEPTS[c]) where.push(CONCEPTS[c].has());
	if (f.release) where.push(RELEASE[f.release]());
	if (f.acclaimed) where.push(wellRated(500, 7));
	// Hidden gems: people who saw them liked them, but not many saw them.
	if (f.obscure)
		where.push(
			sql`${hiddenGemScore} > 0`,
			sql`(films.release_date is null or films.release_date <= ${new Date(Date.now() - 365 * 86_400_000).toISOString().slice(0, 10)})`
		);
	// "Less violent": evidenced by an age rating and the absence of violence tags, or said to be unverified (see below).
	if (f.milder && !o.looseMilder) where.push(milder());
	// Words the vocabulary does not know ("cop", "spy", "courtroom"): in a genre request they are part of what was asked for,
	// so a film must carry them in its labels or lead. Dropping them silently returned popular films that fit only the genre.
	if (!req.similar && !o.relaxed && (f.genres.length || f.themes?.length)) {
		const known = new Set([...f.genres, ...topicWords(text)]);
		for (const w of unusedWords(extractExclusions(spoken).rest, 3, 3).filter((x) => !known.has(x)))
			strictWhere.push(
				anyOf([
					like(w.slice(0, 6)),
					sql`exists (select 1 from ${aboutFrom()} where film_id = ${films.id} and left(lead, 400) ~* ${'\\m' + escapeRe(w.slice(0, 6))})`
				])
			);
	}
	// "Set in Paris", "about time travel": a topic the labels may not carry is looked for in the label or the lead. When that
	// finds too few films (most leads are short) the relaxed retry drops it and ranks by the meaning of the whole request.
	if (!req.similar && !(o.relaxed && o.semantic))
		for (const w of topicWords(text))
			where.push(
				anyOf([
					like(w.slice(0, 7)),
					sql`exists (select 1 from ${aboutFrom()} where film_id = ${films.id} and left(lead, 400) ~* ${'\\m' + escapeRe(w.slice(0, 7))})`
				])
			);
	if (shown.length && !o.allowShown && !f.more)
		where.push(sql`${films.id} not in (${idList(shown)})`);
	// Recommendations skip what this viewer has watched (their own log only: the subquery is keyed by the session user),
	// unless they ask to see something again. Title, person and franchise lookups are not recommendations and keep it.
	const skipWatched = !!o.userId && !REWATCH.test(rawText);
	if (skipWatched)
		where.push(
			sql`not exists (select 1 from watch_events w where w.user_id = ${o.userId} and w.film_id = ${films.id})`
		);

	// A bare "recommend me something": short, no title, genre, place or length in it. The viewer's library decides, or the
	// answer says it cannot (below). Meaning-based search is skipped for it: such a sentence is close to no film in particular.
	const bare =
		!req.similar &&
		req.query.trim() === text.trim() &&
		text.trim().split(/\s+/).length <= 12 &&
		(PICK_FOR_ME.test(text) || !text.trim()) &&
		!/\b(?:ignore|instructions?|prompt|system)\b/i.test(text) &&
		!describe(f).length &&
		!(f.countries?.length || f.languages?.length || f.maxRuntime || f.excludeGenres?.length);

	// ---- 1. "like X"
	let anchor: Awaited<ReturnType<typeof resolveAnchor>> = null;
	if (req.similar) {
		anchor = await resolveAnchor(db, req.variants, f.medium);
		if (!anchor && o.lookup && kind !== 'show') {
			const r = await o.lookup(req.query);
			if (r.status === 'imported') {
				anchor = await resolveAnchor(db, req.variants);
				if (anchor) notes.push({ kind: 'imported', title: anchor.film.title });
			} else if (r.status === 'denied' && r.reason !== 'recent_miss' && r.reason !== 'disabled')
				notes.push({ kind: 'lookup_limited' });
		}
	}
	let match: Match | null = null;
	let structured = false;
	if (anchor) {
		// "Like X" with no word about the kind means more of what X is.
		if (!f.medium) opts.kind = anchor.film.kind;
		const a = await loadTraits(db, anchor.film.id);
		const anchorTitle = a.title;
		if (
			likeness(anchor.variant, anchor.film.title) < 0.98 &&
			!hasPhrase(anchor.variant, anchorTitle)
		)
			notes.push({ kind: 'corrected', from: anchor.variant, to: anchorTitle });
		// "Like Fury Road, but newer": judged against the film named. The film itself is never its own recommendation.
		where.push(sql`${films.id} <> ${a.id}`);
		if (a.year && f.after === null && f.before === null) {
			if (/\b(?:newer|more recent|recent|latest|modern)\b/i.test(text))
				where.push(sql`${films.year} > ${a.year}`);
			else if (/\b(?:older|earlier|classic|vintage)\b/i.test(text))
				where.push(sql`${films.year} < ${a.year}`);
		}
		const pool = await loadPool(db, a, where, opts.kind);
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
		const hints = norm(dropNegated(text.replace(new RegExp(escapeRe(anchorTitle), 'i'), ' ')))
			.split(' ')
			.filter((w) => w.length >= 5 && !UNUSED_STOP.has(w) && !OPENERS.has(w))
			.slice(0, 3);
		const ranked = rankSimilar(
			a,
			pool.map((p) => p.t),
			{
				// Looking for words in leads needs a wider pool than the answer itself.
				limit: hints.length ? 400 : NEEDED * 3 + further,
				boost
			}
		);
		const byId = new Map(pool.map((p) => [p.s.id, p.s]));
		// "But more about space exploration": words the request adds are looked for in each film's Wikipedia lead, and the
		// films that say them come first.
		if (hints.length) {
			const leads = await db
				.select({ id: aboutTable().filmId, lead: aboutTable().lead })
				.from(aboutTable())
				.where(
					inArray(
						aboutTable().filmId,
						ranked.slice(0, 400).map((r) => r.id)
					)
				);
			const re = new RegExp(
				'\\b(?:' + hints.map((h) => escapeRe(h.slice(0, 6))).join('|') + ')',
				'i'
			);
			const said = new Set(leads.filter((l) => re.test(l.lead)).map((l) => l.id));
			if (said.size) ranked.sort((x, y) => Number(said.has(y.id)) - Number(said.has(x.id)));
		}
		// "Like X with psychological twists": the extra words narrow the related films, when enough of them fit.
		const want = [...f.genres, ...(f.themes ?? [])].flatMap(genreStems);
		const fits = want.length
			? ranked.filter((r) =>
					byId.get(r.id)!.genres.some((g) => want.some((st) => g.toLowerCase().includes(st)))
				)
			: ranked;
		// "Psychological thrillers like X": films with the evidence come first, without emptying a small related pool.
		const conceptOk = f.concepts?.length
			? new Set(
					(
						await db
							.select({ id: films.id })
							.from(films)
							.where(
								and(
									inArray(
										films.id,
										ranked.slice(0, 400).map((r) => r.id)
									),
									...f.concepts.flatMap((c) => (CONCEPTS[c] ? [CONCEPTS[c].has()] : []))
								)
							)
					).map((r) => r.id)
				)
			: null;
		if (conceptOk?.size)
			for (const list of [ranked, fits])
				list.sort((x, y) => Number(conceptOk.has(y.id)) - Number(conceptOk.has(x.id)));
		const list = fits.length >= 4 ? fits : ranked;
		// The related films rarely include ones that are about the extra thing asked for ("space exploration"): films of the
		// same genre whose lead says it are added first.
		if (hints.length) {
			// A film's lead rarely repeats the request's wording, so one hint word is enough; the more of them a lead says, the
			// earlier the film comes.
			const hitCount = sql<number>`(select coalesce(sum((lead ~* ('\\m' || h))::int), 0) from ${aboutFrom()}, unnest(${sql`array[${sql.join(
				hints.map((h) => sql`${escapeRe(h.slice(0, 6))}`),
				sql`, `
			)}]::text[]`}) as h where film_id = ${films.id})`;
			const kinds = want.length ? want : a.genres.slice(0, 2);
			const extra = await db
				.select(summaryCols)
				.from(films)
				.where(
					and(
						visible(opts),
						ne(films.id, a.id),
						anyOf(kinds.map(like)),
						sql`${hitCount} > 0`,
						...where
					)
				)
				.orderBy(desc(hitCount), desc(NOTABLE), asc(films.id))
				.limit(NEEDED + further);
			for (const r of extra) {
				found.set(r.id, toSummary(r));
				reasons.set(r.id, `Like ${anchorTitle}, and about ${hints.slice(0, 2).join(' and ')}`);
			}
		}
		for (const r of list.slice(0, NEEDED + further)) {
			found.set(r.id, byId.get(r.id)!);
			const why = describeLink(r);
			reasons.set(r.id, why ? `Like ${anchorTitle}: ${why}` : `Related to ${anchorTitle}`);
		}
		match = { kind: 'anchor', title: anchorTitle };
		f.anchor = anchorTitle;
		structured = true;
	}

	// ---- 1b. "surprise me": any well-documented film inside the stated constraints, a different one each time
	if (!match && !req.similar && f.surprise) {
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
	if (!match && !req.similar) {
		const nf = await namedFranchise(db, text, req.query);
		const picks = (kind?: MediaScope) =>
			nf &&
			franchisePicks(db, nf.slug, text, opts, { userId: o.userId }, nf.continuity, further, kind);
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
	if (!match && !req.similar) {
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

	// ---- 2b. a person named inside the request: their films, narrowed by any genre, era or place also asked for
	if (!match && !req.similar && !bare) {
		const who = await namedPerson(db, text);
		if (who) {
			const credited = sql`exists (select 1 from ${credits} where ${credits.filmId} = ${films.id} and ${credits.personId} = ${who.id} and (${credits.role} in ('director', 'cast') or (${credits.role} = 'writer' and ${films.kind} = 'show')))`;
			// A name must not be read as genre words ("Maria" is one typo from "mafia"): genres come from the rest of the text.
			const rest = text.replace(new RegExp(escapeRe(who.name), 'i'), ' ');
			const parsed = parseQuery(rest).genres;
			const genres = [...parsed, ...(await catalogGenreWords(db, rest, parsed))];
			const genreWhere = genres.length
				? [anyOf(genres.flatMap((g) => genreStems(g).map(like)))]
				: [];
			const rows = await db
				.select(summaryCols)
				.from(films)
				.where(and(visible(opts), credited, ...genreWhere, ...where))
				.orderBy(desc(qualityScore), desc(NOTABLE), posterFirst, asc(films.id))
				.limit(MAX_CANDIDATES + further);
			if (rows.length) {
				for (const r of rows) {
					found.set(r.id, toSummary(r));
					reasons.set(r.id, `With ${who.name}`);
				}
				match = { kind: 'person', name: who.name };
				structured = true;
			} else {
				// Their films are not offered (none visible): say so rather than answer with unrelated films.
				match = { kind: 'person', name: who.name };
				structured = true;
			}
		}
	}

	// ---- 3. genre, origin, era
	const stems = (genre: string) => genreStems(genre).map(like);
	// The first sentence of the lead says what a film is ("a Filipino horror film") for the many that carry no genre label.
	const leadSays = (g: string) =>
		sql`exists (select 1 from ${aboutFrom()} where film_id = ${films.id} and left(lead, 220) ~* ${'\\m(?:' + genreStems(g).map(escapeRe).join('|') + ')\\w*\\s+(?:film|movie)'})`;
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
	if (!match && !req.similar) {
		where.push(...strictWhere);
		if (f.genres.length) where.unshift(anyOf(genrePreds));
		else if (themePreds.length) where.unshift(anyOf(themePreds)); // "coming-of-age films": a theme alone is still a filter
		// The watched filter alone is not a request for anything: only the viewer's own words make this a listing. "Good TV shows"
		// is one too, unless it is a title ("The Morning Show").
		const sameTitle = (s: FilmSummary) =>
			[s.title, s.titleOriginal].some((t) => t && likeness(req.query, t) >= SAME_TITLE);
		const onlyKind = where.length <= (skipWatched ? 1 : 0) && kind === 'show' && !bare;
		const isTitle =
			onlyKind &&
			(await searchFilms(db, rawText, { kind: 'all', limit: 5 })).some(
				(s) => sameTitle(s) || likeness(rawText, s.title) >= SAME_TITLE
			);
		if (isTitle) opts.kind = 'all';
		const named =
			onlyKind && (isTitle || namesSomething(text.replace(/\b(?:TV|Shows?|Series)\b/g, '')));
		if (where.length > (skipWatched ? 1 : 0) || (onlyKind && !named)) {
			const rank = sql`(${sql.join(
				[...genrePreds, ...themePreds].map((p) => sql`(case when ${p} then 1 else 0 end)`),
				sql` + `
			)})`;
			// Among equal matches a film whose labels are mostly the requested genre beats one that merely carries it among many
			// (Wikidata genre lists are long and uneven).
			const purity = sql`(${rank})::float / greatest(cardinality(${films.genres}), 1)`;
			// Without a named language or country, films originally in English lead (others are never left out).
			const prefersEnglish = !(f.countries?.length || f.languages?.length || f.origin);
			const base = await db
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
				.limit(MAX_CANDIDATES + further);
			let rows: FilmSummary[] = base.map(toSummary);
			// What the viewer described ("cozy small town") ranks the films that already satisfy every constraint, by meaning.
			// (A relaxed retry means a word of the request matched nothing: the words themselves are then the best signal left.)
			const meaning = f.query ?? (o.relaxed ? extractExclusions(text).rest : undefined);
			if (o.semantic && meaning) {
				const v = await o.semantic(meaning).catch(() => null);
				const sem = v ? await semanticSearch(db, v, { ...opts, where, limit: 60 + further }) : [];
				const top = sem.length ? Math.max(...sem.map((h) => h.sim)) : 0;
				// A topic that no lead mentions is only a fair answer when something in the catalog is close to it in meaning.
				if (top < MIN_SIM - 0.05 && o.relaxed && topicWords(text).length) rows = [];
				else if (top >= MIN_SIM - 0.05) {
					const close = sem
						.filter((h) => h.sim >= top - 0.1)
						.sort((a, b) => hybridScore(b) - hybridScore(a))
						.map((h) => h.film);
					const seen = new Set(close.map((c) => c.id));
					rows = [...close, ...rows.filter((r) => !seen.has(r.id))].slice(
						0,
						MAX_CANDIDATES + further
					);
				}
			}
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
			if (f.genres.length && !f.origin)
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
			if (o.semantic && !bare && !hits.some(known) && !namesSomething(text)) {
				const v = await o.semantic(text).catch(() => null);
				const sem = v ? await semanticSearch(db, v, { ...opts, where, limit: 40 + further }) : [];
				const top = sem.length ? Math.max(...sem.map((h) => h.sim)) : 0;
				if (top >= MIN_SIM) {
					const best = sem
						.filter((h) => h.sim >= Math.max(MIN_SIM - 0.02, top - 0.08))
						.sort((a, b) => hybridScore(b) - hybridScore(a))
						.slice(0, NEEDED + further);
					hits = best.map((h) => h.film);
					for (const h of best)
						reasons.set(
							h.film.id,
							`Close to what you described · ${h.film.genres.slice(0, 2).join(', ')}`.replace(
								/ · $/,
								''
							)
						);
					match = { kind: 'described' };
					structured = true;
				}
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

	const matched = found.size;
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
		...(s.rating ? { rating: { score: s.rating.score, votes: s.rating.votes } } : {})
	}));
	// The line under each pick: what matched, from evidence, then the provider's score. The model never writes it.
	// A claim is made for a film only if that film passes the rule: films also arrive through the franchise, person, title and
	// "similar" paths, which do not apply the request's rules, so each id is checked against them here.
	const wantMilder = !!f.milder && !o.looseMilder;
	const wantConcepts = req.similar ? [] : (f.concepts ?? []).filter((c) => CONCEPTS[c]);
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
	const verified = {
		milder: wantMilder && every((p) => p.milder),
		noSupernatural: wantNoSuper && every((p) => p.noSuper),
		twist: wantConcepts.includes('plot_twist') && every((p) => p.concepts.includes('plot_twist'))
	};
	const hit = (t: string) => t.length >= 2 && hasPhrase(req.query, t);
	if (!match && structured && !req.similar) {
		const words = unusedWords(extractExclusions(spoken).rest).filter((w) => !f.genres.includes(w));
		if (words.length) notes.push({ kind: 'unmatched', words });
	}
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
	if (req.similar && !anchor) match = { kind: 'missing', title: req.query.slice(0, 80) };
	if (!o.userId && WATCHED_ASK.test(rawText)) notes.push({ kind: 'watched_signin' });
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
		...(personal ? { personal } : {}),
		...(strictWhere.length ? { strict: true } : {})
	};
}
