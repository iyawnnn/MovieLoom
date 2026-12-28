// Titles by what they are about. Three kinds of evidence, added up in SQL so the whole catalog is judged: how close the title's
// embedding is to the request (pgvector, exact scan: a few ms, and an index would cost accuracy), the theme words its TMDB
// keywords and overview carry, and, for "like X", the rarer keywords and genres it shares with X. Embeddings alone lean on
// titles ("Breaking Bad" sits beside "Breaking Away"), which is why the keywords count too.
// The query vector is injected: without one (AI off, quota spent, tests) the words decide alone.
import { and, sql, type SQL } from 'drizzle-orm';
import type { FilmSummary } from '../../types';
import { aboutFrom } from '../ai/about';
import { films } from '../db/schema';
import type { Db } from '../db/types';
import { whenTmdb } from '../providers';
import { qualityScore } from './quality';
import { summaryCols, toSummary, visible, type CatalogOptions } from './common';

export type QueryEmbedder = (text: string) => Promise<number[] | null>;
export interface SemanticHit {
	film: FilmSummary;
	/** Cosine similarity, 0..1 for text embeddings of this kind. 0 without a vector. */
	sim: number;
	/** Share of the theme words the title carries, 0..1. */
	words: number;
	/** Everything above plus audience quality, which only settles close calls. */
	score: number;
	/** Keywords it shares with the reference title, rarest first. */
	shared: string[];
}

export interface SemanticOptions extends CatalogOptions {
	/** Extra constraints (era, origin, runtime, exclusions) on the same `films` table. */
	where?: SQL[];
	limit?: number;
	/** Patterns from reco/themes.ts, each tried at the start of a word. */
	terms?: string[];
	like?: Reference;
}
/** The title a request compares to: what it is about, never its name. */
export interface Reference {
	id: string;
	text: string;
	genres: string[];
	keywords: { word: string; weight: number }[];
	directors: string[];
}

const list = (xs: string[]) =>
	xs.length
		? sql`array[${sql.join(
				xs.map((x) => sql`${x}`),
				sql`, `
			)}]::text[]`
		: sql`'{}'::text[]`;
const perFilm = (on: SQL, off: SQL) =>
	whenTmdb(
		() => sql`coalesce(${on}, 0)`,
		() => off
	);

/** What a title is about, from its overview and keywords. Rare keywords weigh more; notes about the production weigh nothing. */
export async function loadReference(db: Db, id: string): Promise<Reference> {
	const one = async <T>(q: SQL) =>
		((await db.execute<Record<string, unknown>>(q)) as { rows: T[] }).rows;
	const [[text], keywords, directors] = await Promise.all([
		one<{ about: string | null; genres: string[] }>(
			whenTmdb(
				() => sql`select coalesce(nullif(t.overview, ''), (select x.lead from film_text x where x.film_id = f.id)) as about,
					coalesce(t.genres, '{}') as genres from films f left join film_tmdb t on t.film_id = f.id where f.id = ${id}`,
				() =>
					sql`select (select x.lead from film_text x where x.film_id = f.id) as about, '{}'::text[] as genres from films f where f.id = ${id}`
			)
		),
		one<{ word: string; n: number }>(
			whenTmdb(
				() => sql`select k as word, count(*)::int as n from film_tmdb t, unnest(t.keywords) k
					where k in (select unnest(keywords) from film_tmdb where film_id = ${id})
					and k !~* 'stinger|woman director|^based on|^sequel|^prequel|^remake|^spin.?off' group by k`,
				() => sql`select '' as word, 0 as n where false`
			)
		),
		one<{ id: string }>(
			sql`select person_id as id from credits where film_id = ${id} and role = 'director' limit 5`
		)
	]);
	return {
		id,
		text: `${
			keywords.length
				? `Themes: ${keywords
						.map((k) => k.word)
						.slice(0, 12)
						.join(', ')}. `
				: ''
		}${text?.about ?? ''}`.slice(0, 500),
		genres: text?.genres ?? [],
		keywords: keywords.map((k) => ({ word: k.word, weight: Math.log(7000 / (1 + k.n)) })),
		directors: directors.map((d) => d.id)
	};
}

export async function semanticSearch(
	db: Db,
	vector: number[] | null,
	o: SemanticOptions = {}
): Promise<SemanticHit[]> {
	const lit = vector && `[${vector.map((x) => Number(x.toFixed(6))).join(',')}]`;
	const sim = lit
		? sql<number>`coalesce(1 - (select e.embedding <=> ${lit}::vector from film_embeddings e where e.film_id = films.id), 0)`
		: sql<number>`0`;
	const terms = o.terms ?? [];
	// Several of the words in ONE keyword ("father son relationship") say more than the same words scattered over an overview.
	const inKeyword = terms.length
		? perFilm(
				sql`(select max(n) from (select (select count(*) from unnest(${list(terms)}) w where k ~* ('\\m(' || w || ')')) as n from film_tmdb t, unnest(t.keywords) k where t.film_id = films.id) x)`,
				sql`0`
			)
		: sql`0`;
	const inText = terms.length
		? sql`(select count(distinct w) from unnest(${list(terms)}) w, ${aboutFrom()} a where a.film_id = films.id and a.lead ~* ('\\m(' || w || ')'))`
		: sql`0`;
	const n = Math.max(terms.length, 1);
	const words = sql<number>`(greatest(${inKeyword}, 0.7 * ${inText}) / ${n}::float)`;
	const hits = terms.length
		? perFilm(
				sql`(select count(*) from film_tmdb t, unnest(t.keywords) k where t.film_id = films.id and k ~* ${'\\m(' + terms.join('|') + ')'})`,
				sql`0`
			)
		: sql`0`;
	// An overview says "mother" of many films; a keyword, better several, says what the film is about. A title that repeats the
	// word ("Mama") sits close to the request for that reason alone.
	const evidence = terms.length
		? sql`((0.1 * ${inKeyword} + 0.07 * ${inText}) / ${n}::float + 0.015 * least(${hits}, 3) - case when films.search_text ~ ${'\\m(' + terms.join('|') + ')'} then 0.05 else 0 end)`
		: sql`0`;
	const like = o.like;
	const total = like?.keywords.reduce((t, k) => t + k.weight, 0) || 1;
	const shared = like?.keywords.length
		? perFilm(
				sql`(select sum(a.w) from film_tmdb t, unnest(t.keywords) k(k), unnest(${list(like.keywords.map((k) => k.word))}, ${sql.raw(`array[${like.keywords.map((k) => k.weight.toFixed(3)).join(',')}]::float[]`)}) a(k, w) where t.film_id = films.id and a.k = k.k)`,
				sql`0`
			)
		: sql`0`;
	const genres = like?.genres.length
		? perFilm(
				sql`(select cardinality(array(select unnest(t.genres) intersect select unnest(${list(like.genres)})))::float / greatest(1, cardinality(array(select unnest(t.genres) union select unnest(${list(like.genres)})))) from film_tmdb t where t.film_id = films.id)`,
				sql`0`
			)
		: sql`0`;
	const linked = like
		? sql`(case when exists (select 1 from related r where r.film_id = ${like.id} and r.related_id = films.id and ${whenTmdb(
				() => sql`true`,
				() => sql`r.source <> 'tmdb'`
			)}) then 0.08 else 0 end
			+ case when exists (select 1 from credits c where c.film_id = films.id and c.role = 'director' and c.person_id = any(${list(like.directors)})) then 0.03 else 0 end)`
		: sql`0`;
	const score = sql<number>`(${sim} + ${evidence} + 0.5 * least(${shared} / ${total}::float, 0.4) + 0.08 * ${genres} + ${linked} + 0.12 * ${qualityScore})`;
	const rows = await db
		.select({
			...summaryCols,
			sim: sim.as('sim'),
			words: words.as('words'),
			score: score.as('score'),
			shared: (like?.keywords.length
				? sql<string[]>`${whenTmdb(
						() =>
							sql`array(select k from film_tmdb t, unnest(t.keywords) k where t.film_id = films.id and k = any(${list(like.keywords.map((k) => k.word))}))`,
						() => sql`'{}'::text[]`
					)}`
				: sql<string[]>`'{}'::text[]`
			).as('shared')
		})
		.from(films)
		.where(
			and(
				visible(o),
				...(like ? [sql`films.id <> ${like.id}`] : []),
				...(lit
					? [
							// A film with neither labels nor a lead embeds as little more than its title and sits near every vague request.
							sql`(cardinality(${films.genres}) > 0 or exists (select 1 from film_text t where t.film_id = films.id))`
						]
					: []),
				...(o.where ?? [])
			)
		)
		.orderBy(sql`score desc`, films.id)
		.limit(Math.min(o.limit ?? 30, 500));
	const weight = new Map(like?.keywords.map((k) => [k.word, k.weight]));
	return rows.map(({ sim: s, words: w, score: sc, shared: sh, ...r }) => ({
		film: toSummary(r),
		sim: Number(s),
		words: Number(w),
		score: Number(sc),
		shared: [...(sh ?? [])].sort((a, b) => (weight.get(b) ?? 0) - (weight.get(a) ?? 0))
	}));
}
/** Below this the request matched nothing in particular (measured: nonsense text tops out near 0.43, real requests 0.55+). */
export const MIN_SIM = 0.5;
