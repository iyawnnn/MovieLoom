// Fuzzy title and person search on the trigram indexes (SPEC FR-S). The query only ever reaches SQL as a bound parameter.
import { and, asc, desc, sql } from 'drizzle-orm';
import type { FilmSummary } from '../../types';
import { credits, films, people } from '../db/schema';
import type { Db } from '../db/types';
import {
	clampLimit,
	clampOffset,
	summaryCols,
	toSummary,
	visible,
	type CatalogOptions
} from './common';

export interface SearchOptions extends CatalogOptions {
	limit?: number;
	offset?: number;
}

const MAX_QUERY = 100;
const MIN_QUERY = 2;
const YEAR = /\b(1[89]\d\d|20\d\d)\b/;

export async function searchFilms(
	db: Db,
	query: string,
	o: SearchOptions = {}
): Promise<FilmSummary[]> {
	const raw = String(query ?? '').slice(0, MAX_QUERY);
	const year = YEAR.exec(raw)?.[1];
	const text = raw.replace(YEAR, ' ').replace(/\s+/g, ' ').trim();
	if (text.length < MIN_QUERY) return [];

	const q = sql`unaccent(lower(${text}::text))`;
	const sim = (col: unknown) =>
		sql`greatest(similarity(${col}, ${q}), word_similarity(${q}, ${col}))`;
	const matches = (col: unknown) => sql`(${col} % ${q} or ${q} <% ${col})`;

	const personRows = sql`from ${credits} inner join ${people} on ${people.id} = ${credits.personId}
		where ${credits.filmId} = ${films.id} and ${credits.role} in ('director', 'cast')`;
	const personMatch = sql`exists (select 1 ${personRows} and ${matches(people.searchText)})`;
	const personScore = sql`coalesce((select max(${sim(people.searchText)}) ${personRows}), 0) * 0.9`;

	const score = sql<number>`greatest(${sim(films.searchText)}, ${personScore})
		+ (case when starts_with(${films.searchText}, ${q}) then 1 else 0 end)
		+ (case when ${year ? sql`${films.year} = ${Number(year)}` : sql`false`} then 0.5 else 0 end)`;

	const rows = await db
		.select(summaryCols)
		.from(films)
		.where(and(visible(o, { allowB: true }), sql`(${matches(films.searchText)} or ${personMatch})`))
		.orderBy(desc(score), asc(films.id))
		.limit(clampLimit(o.limit))
		.offset(clampOffset(o.offset));
	return rows.map((r) => toSummary(r, o.imageBase));
}
