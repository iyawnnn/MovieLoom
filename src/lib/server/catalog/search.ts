// Title, person and series search. One ranking, strongest evidence first:
//   exact title (any original, English, Tagalog or alternative title) > title prefix > every word starts a title word >
//   title contains > a typo away from a title (edit distance, not loose trigram overlap) > a person in the film.
// A year in the query ("dune 1984") separates same-title films; popularity (Wikipedia language editions, or TMDB's when it is on) breaks ties.
// Missing artwork never lowers a film. Tier C (adult) never appears. A film flagged Mature IS found by search: naming a
// film is explicit intent, and the card carries the Mature badge. Shelves, browse and recommendations stay gated.
// The query only ever reaches SQL as a bound parameter; the tokens interpolated into patterns are letters and digits only.
import { sql, type SQL } from 'drizzle-orm';
import type { FilmSummary } from '../../types';
import { norm } from '../ingest/match';
import { whenTmdb } from '../providers';
import { films as sqlFilms } from '../db/schema';
import type { Db } from '../db/types';
import { popularityCol, ratingVotesCol, weightedRating } from './quality';
import {
	clampLimit,
	clampOffset,
	MAINSTREAM,
	ofKind,
	summaryCols,
	toSummary,
	type CatalogOptions
} from './common';

export interface SearchOptions extends CatalogOptions {
	limit?: number;
	offset?: number;
	/**
	 * Hold the results to what a recommendation may choose: a mature-rated film needs mainstream evidence. Search itself leaves
	 * this off, because a title the viewer typed should be found; recommendation code, which chooses films for them, turns it on.
	 */
	forRecommendation?: boolean;
	/** Keep films from this decade (1980 means 1980 to 1989). Applied in SQL before the page is cut. */
	decade?: number;
	/** Keep films tagged with this raw genre label. Applied in SQL before the page is cut. */
	genre?: string;
	/** One credited person: their id, or `name` when the page that links here knows only the full name. */
	person?: string;
	/** Order of the matches. Relevance is the default; the others keep relevance as the tie-break. */
	sort?: 'relevance' | 'newest' | 'oldest' | 'rating';
}

export type MatchKind = 'exact' | 'prefix' | 'words' | 'contains' | 'fuzzy' | 'person';
export interface SearchHit extends FilmSummary {
	director: string | null;
	match: MatchKind;
}
export interface PersonHit {
	id: string;
	name: string;
	films: number;
}
/** One person: every id they are held under, and the spellings of their name. */
interface Person {
	id: string;
	name: string;
	ids: string[];
	/** Names no other person we hold has: safe to look for in a cast list that carries names only. */
	names: string[];
}
export interface SeriesHit {
	id: string;
	name: string;
	films: number;
}
export interface ParsedQuery {
	/** Normalised search text without the year. */
	key: string;
	/** `key` without a leading article ("the", "a", "ang", "mga"). */
	keyBare: string;
	/** `key` before a leading or trailing "movie" or "show" was taken off: some titles really end that way. */
	keyFull: string;
	tokens: string[];
	year: number | null;
}
export interface Facet {
	value: string;
	count: number;
}
export interface SearchFacets {
	decades: Facet[];
	genres: Facet[];
}
export interface SearchResult {
	query: ParsedQuery | null;
	films: SearchHit[];
	people: PersonHit[];
	series: SeriesHit[];
	/** Set when the answer is one person's titles. */
	person: { id: string; name: string } | null;
}

const MAX_QUERY = 100;
const FILLER = new Set(
	'movie movies film films pelikula show shows tv series teleserye'.split(' ')
);
const ARTICLE = /^(the|a|an|ang|mga|ang mga) /;
const YEAR = /(?:^|\s)((?:18|19|20)\d\d)(?=\s|$)/;

export function parseQuery(raw: string): ParsedQuery | null {
	let text = norm(String(raw ?? '').slice(0, MAX_QUERY));
	let year: number | null = null;
	const m = YEAR.exec(text);
	if (m && text.replace(m[0], ' ').trim().length >= 2) {
		year = Number(m[1]);
		text = text.replace(m[0], ' ').replace(/\s+/g, ' ').trim();
	}
	const keyFull = text;
	let tokens = text.split(' ').filter(Boolean);
	const trimmed = tokens.filter((t, i) => !(FILLER.has(t) && (i === 0 || i === tokens.length - 1)));
	if (trimmed.length && trimmed.length < tokens.length) tokens = trimmed;
	const key = tokens.join(' ');
	if (key.length < 2) return null;
	return { key, keyBare: key.replace(ARTICLE, ''), keyFull, tokens: tokens.slice(0, 6), year };
}

const col = (name: string) => sql.raw(`films.${name}`);
const editLimit = (key: string) => (key.length <= 4 ? 1 : key.length <= 9 ? 2 : 3);

/** How well known a title is, on a log scale; it breaks ties between equal matches. */
const audience = sql`least(greatest(ln(1 + coalesce((${col('src')} #>> '{sitelinks,value}')::int, 0)), ln(1 + ${ratingVotesCol}) / 1.5, ln(1 + ${popularityCol})), 7) + (case when ${col('tier')} = 'A' then 1 else 0 end)`;

/** SQL predicates and scores for one parsed query (shared by search and its facets). */
function predicates(q: ParsedQuery, personIds: string[]) {
	const keys = sql`array[${q.key}, ${q.keyBare}, ${q.keyFull}]::text[]`;
	const exact = sql`(${col('title_keys')} && ${keys})`;
	const prefix = sql`exists (select 1 from unnest(${col('title_keys')}) k where k like ${q.key + '%'} or k like ${q.keyBare + '%'})`;
	const words = q.tokens.length
		? sql.join(
				q.tokens.map((t) => sql`${col('search_text')} ~ ${'(^| )' + t}`),
				sql` and `
			)
		: sql`false`;
	const contains = sql`${col('search_text')} like ${'%' + q.key + '%'}`;
	// A sentence that contains a whole title ("movies like Coherence with confusing timelines"): needs a sentence-sized
	// query and a title of 8+ characters, so short titles ("It", "Up") do not match everywhere.
	const inSentence =
		q.key.split(' ').length >= 3
			? sql`exists (select 1 from unnest(${col('title_keys')}) k where length(k) >= 8 and position(' ' || k || ' ' in ${' ' + q.key + ' '}) > 0)`
			: sql`false`;
	const lim = editLimit(q.key);
	// A typo anywhere in a whole title, or a typo in the first letters of a longer one typed so far ("shuter isl").
	const typedSoFar =
		q.key.length >= 5
			? sql` or exists (select 1 from unnest(${col('title_keys')}) k where k like ${q.key.slice(0, 2) + '%'} and levenshtein_less_equal(left(k, ${q.key.length}), ${q.key}, ${lim}) <= ${lim})`
			: sql``;
	const fuzzy = sql`(((${col('search_text')} % ${q.key} or ${q.key} <% ${col('search_text')}) and exists (select 1 from unnest(${col('title_keys')}) k where levenshtein_less_equal(k, ${q.key}, ${lim}) <= ${lim}))${typedSoFar})`;
	const person = personIds.length
		? sql`exists (select 1 from credits pc where pc.film_id = films.id and pc.role in ('director', 'cast', 'writer') and pc.person_id = any(${sql.raw(`array[${personIds.map((i) => `'${i.replace(/'/g, "''")}'`).join(',')}]::text[]`)}))`
		: sql`false`;
	const kind = sql<MatchKind>`case when ${exact} then 'exact' when ${prefix} then 'prefix' when ${words} then 'words'
		when ${contains} or ${inSentence} then 'contains' when ${fuzzy} then 'fuzzy' when ${person} then 'person' end`;
	const base = sql`case when ${exact} then 100 when ${prefix} then 80 when ${words} then 60 when ${contains} then 45 when ${inSentence} then 40
		when ${fuzzy} then 55 - 5 * (select min(levenshtein_less_equal(k, ${q.key}, ${lim})) from unnest(${col('title_keys')}) k)
		when ${person} then 50 else 0 end`;
	const year = q.year
		? sql`case when ${col('year')} = ${q.year} then 30 when abs(${col('year')} - ${q.year}) <= 1 then 10 else -15 end`
		: sql`0`;
	const popularity = audience;
	return {
		where: sql`(${exact} or ${prefix} or ${words} or ${contains} or ${inSentence} or ${fuzzy} or ${person})`,
		kind,
		score: sql<number>`${base} + ${year} + ${popularity}`
	};
}

/** A person held under a Wikidata id and a TMDB id is one person (ingest/people.ts). */
const personKey = sql.raw(`coalesce(p.src #>> '{sameAs,value}', p.id)`);

/** The person a link names. Null when nobody has that id, or when two people share the name: then the names are searched. */
async function findPerson(db: Db, person: string, query: string): Promise<Person | null> {
	const key = norm(query);
	const byName = person === 'name';
	const { rows } = (await db.execute(
		byName
			? sql`select p.id, p.name, p.search_text as text, ${personKey} as key, true as mine from people p where p.search_text = ${key}`
			: sql`with me as (select ${personKey} as key from people p where p.id = ${person}),
				mine as (select p.search_text from people p, me where ${personKey} = me.key)
				select p.id, p.name, p.search_text as text, ${personKey} as key, ${personKey} = me.key as mine from people p, me
				where ${personKey} = me.key or p.search_text in (select search_text from mine)`
	)) as { rows: { id: string; name: string; text: string; key: string; mine: boolean }[] };
	if (byName) {
		if (!key || new Set(rows.map((r) => r.key)).size > 1) return null;
		const name = query.trim();
		return {
			id: rows[0]?.id ?? 'name',
			name: rows[0]?.name ?? name,
			ids: rows.map((r) => r.id),
			names: [...new Set([name, ...rows.map((r) => r.name)])]
		};
	}
	const mine = rows.filter((r) => r.mine);
	if (!mine.length) return null;
	const shared = new Set(rows.filter((r) => !r.mine).map((r) => r.text));
	return {
		id: person,
		name: mine.find((r) => r.id === person)!.name,
		ids: mine.map((r) => r.id),
		names: [...new Set(mine.filter((r) => !shared.has(r.text)).map((r) => r.name))]
	};
}

const textArray = (xs: string[]) =>
	sql`array[${sql.join(
		xs.map((x) => sql`${x}`),
		sql`, `
	)}]::text[]`;

/** The titles a person directed, wrote, created or acted in. */
function creditedTo(p: Person): SQL {
	const parts = [
		...(p.ids.length
			? [
					sql`exists (select 1 from credits pc where pc.film_id = films.id and pc.role in ('director', 'cast', 'writer') and pc.person_id = any(${textArray(p.ids)}))`
				]
			: []),
		...(p.names.length
			? [
					whenTmdb(
						() => sql`exists (select 1 from film_tmdb pt where pt.film_id = films.id and not pt.adult and (pt.directors && ${textArray(p.names)}
							or ${sql.join(
								p.names.map(
									(n) => sql`pt.extras @> ${JSON.stringify({ cast: [{ name: n }] })}::jsonb`
								),
								sql` or `
							)}))`,
						() => sql`false`
					)
				]
			: [])
	];
	return parts.length ? sql`(${sql.join(parts, sql` or `)})` : sql`false`;
}

/** People whose name matches: full name, all words, or a surname/word of at least 4 letters; typos by edit distance. */
async function findPeople(db: Db, q: ParsedQuery): Promise<(PersonHit & { ids: string[] })[]> {
	const allWords = sql.join(
		q.tokens.map((t) => sql`p.search_text ~ ${'(^| )' + t}`),
		sql` and `
	);
	const wholeWord =
		q.tokens.length === 1 && q.key.length >= 4
			? sql`p.search_text ~ ${'(^| )' + q.key + '( |$)'}`
			: sql`false`;
	const lim = Math.min(2, editLimit(q.key));
	const typo =
		q.tokens.length >= 2
			? sql`(p.search_text % ${q.key} and levenshtein_less_equal(p.search_text, ${q.key}, ${lim}) <= ${lim})`
			: sql`false`;
	const rows = (await db.execute(sql`
		select min(p.id) as id, min(p.name) as name, array_agg(distinct p.id) as ids, count(distinct c.film_id)::int as films
		from people p join credits c on c.person_id = p.id and c.role in ('director', 'cast', 'writer')
		where p.search_text = ${q.key} or (${q.tokens.length >= 2 ? allWords : sql`false`}) or ${wholeWord} or ${typo}
		group by ${personKey}
		order by bool_or(p.search_text = ${q.key}) desc, films desc
		limit 3`)) as { rows: (PersonHit & { ids: string[] })[] };
	return rows.rows;
}

async function findSeries(db: Db, q: ParsedQuery): Promise<SeriesHit[]> {
	const allWords = sql.join(
		q.tokens.map((t) => sql`ml_norm(s.name) ~ ${'(^| )' + t}`),
		sql` and `
	);
	const rows = (await db.execute(sql`
		select s.id, s.name, count(f.id)::int as films
		from series s join series_members m on m.series_id = s.id join films f on f.id = m.film_id and f.tier <> 'C'
		where ${allWords}
		group by s.id, s.name
		order by (ml_norm(s.name) = ${q.key}) desc, films desc
		limit 5`)) as { rows: SeriesHit[] };
	return rows.rows;
}

const baseWhere = (where: SQL, o: SearchOptions) =>
	sql`${col('tier')} <> 'C' and ${ofKind(o.kind) ?? sql`true`} and ${where}${o.forRecommendation ? sql` and (${col('mature')} = false or ${MAINSTREAM})` : sql``}`;

/** Decade and genre narrow the whole match set, so they run before the page is cut (never on one page of results). */
function filterWhere(o: SearchOptions, skip?: 'decade' | 'genre'): SQL {
	const parts: SQL[] = [];
	if (skip !== 'decade' && Number.isInteger(o.decade) && o.decade! >= 1800 && o.decade! <= 2100)
		parts.push(sql` and ${col('year')} >= ${o.decade} and ${col('year')} < ${o.decade! + 10}`);
	if (skip !== 'genre' && o.genre)
		parts.push(sql` and ${o.genre.slice(0, 80)} = any(${col('genres')})`);
	return sql.join(parts, sql``);
}

const orderBy = (score: SQL<number>, sort: SearchOptions['sort']) => {
	const tail = [sql`${score} desc`, sql`${col('id')} asc`];
	if (sort === 'newest') return [sql`${col('year')} desc nulls last`, ...tail];
	if (sort === 'rating') return [sql`${weightedRating} desc nulls last`, ...tail];
	if (sort === 'oldest') return [sql`${col('year')} asc nulls last`, ...tail];
	return tail;
};

/**
 * Decade and genre counts over the whole match set. Each facet ignores its own filter (so the other options stay visible
 * and switchable) but honours the other one, which keeps the numbers equal to what a click would show.
 */
export async function searchFacets(
	db: Db,
	query: string,
	o: SearchOptions = {}
): Promise<SearchFacets> {
	const person = o.person ? await findPerson(db, o.person, query) : null;
	const q = parseQuery(query);
	if (!q && !person) return { decades: [], genres: [] };
	const where = person
		? creditedTo(person)
		: predicates(
				q!,
				(await findPeople(db, q!)).flatMap((p) => p.ids)
			).where;
	const base = baseWhere(where, o);
	const [d, g] = await Promise.all([
		db.execute(sql`select (films.year / 10) * 10 as v, count(*)::int as n from films
			where ${base}${filterWhere(o, 'decade')} and films.year is not null group by 1 order by 1 desc limit 20`),
		db.execute(sql`select x as v, count(*)::int as n from films, unnest(films.genres) x
			where ${base}${filterWhere(o, 'genre')} group by 1 order by 2 desc, 1 asc limit 12`)
	]);
	const rowsOf = (r: unknown) => (r as { rows: { v: number | string; n: number }[] }).rows;
	return {
		decades: rowsOf(d).map((r) => ({ value: String(r.v), count: r.n })),
		genres: rowsOf(g).map((r) => ({ value: String(r.v), count: r.n }))
	};
}

export async function searchAll(
	db: Db,
	query: string,
	o: SearchOptions = {}
): Promise<SearchResult> {
	const q = parseQuery(query);
	const person = o.person ? await findPerson(db, o.person, query) : null;
	if (!q && !person) return { query: null, films: [], people: [], series: [], person: null };
	const [people, series] = person
		? [[], []]
		: await Promise.all([findPeople(db, q!), findSeries(db, q!)]);
	const { where, kind, score } = person
		? { where: creditedTo(person), kind: sql<MatchKind>`'person'`, score: sql<number>`${audience}` }
		: predicates(
				q!,
				people.flatMap((p) => p.ids)
			);
	const director: SQL<string | null> =
		sql`(select pp.name from credits dc join people pp on pp.id = dc.person_id
		where dc.film_id = films.id and dc.role = 'director' order by dc.billing nulls last limit 1)`;
	const rows = await db
		.select({ ...summaryCols, director, match: kind, score })
		.from(sqlFilms)
		.where(sql`${baseWhere(where, o)}${filterWhere(o)}`)
		.orderBy(...orderBy(score, o.sort))
		.limit(clampLimit(o.limit))
		.offset(clampOffset(o.offset));
	const films = rows.map((row) => ({
		...toSummary(row),
		director: row.director,
		match: row.match
	}));
	return {
		query: q,
		films,
		people: people.map(({ id, name, films }) => ({ id, name, films })),
		series,
		person: person && { id: person.id, name: person.name }
	};
}

export async function searchFilms(
	db: Db,
	query: string,
	o: SearchOptions = {}
): Promise<FilmSummary[]> {
	return (await searchAll(db, query, o)).films.map((hit) => {
		const summary: FilmSummary = { ...hit };
		delete (summary as Partial<SearchHit>).director;
		delete (summary as Partial<SearchHit>).match;
		return summary;
	});
}
