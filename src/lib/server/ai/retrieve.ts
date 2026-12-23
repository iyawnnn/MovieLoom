// Candidate retrieval for the companion: only films that exist in the catalog, from Wikidata-sourced columns.
// Trakt and YouTube data never enter here (SPEC FR-AI2): Candidate is built field by field from `films` and `credits`.
import { and, asc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { searchFilms } from '../catalog';
import { posterFirst, summaryCols, toSummary, visible } from '../catalog/common';
import { credits, films, people } from '../db/schema';
import type { Db } from '../db/types';
import { parseQuery } from '../reco/parse';
import type { FilmSummary } from '../../types';
import { MAX_CANDIDATES, type Candidate } from './companion';

export interface RetrieveOptions {
	/** The previous user message, so a follow-up ("something older") keeps its topic. */
	previousText?: string;
	includeMature?: boolean;
	imageBase?: string;
}
export interface Retrieved {
	candidates: Candidate[];
	/** Display summaries of the same films, for the response. */
	films: Map<string, FilmSummary>;
}

export async function retrieveCandidates(
	db: Db,
	text: string,
	o: RetrieveOptions = {}
): Promise<Retrieved> {
	const prev = o.previousText ? parseQuery(o.previousText) : {};
	const f = parseQuery(text, prev);
	const opts = { includeMature: o.includeMature, imageBase: o.imageBase };
	const found = new Map<string, FilmSummary>();

	const where: SQL[] = [];
	if (f.genres.length) {
		// Catalog genres are Wikidata labels ("horror film"), the parser's words are stems.
		const any = f.genres.map(
			(g) => sql`exists (select 1 from unnest(${films.genres}) as g where g ilike ${'%' + g + '%'})`
		);
		where.push(sql`(${sql.join(any, sql` or `)})`);
	}
	if (f.origin === 'PH') where.push(sql`'Philippines' = any(${films.countries})`);
	if (f.origin === 'INTL') where.push(sql`not ('Philippines' = any(${films.countries}))`);
	if (f.after !== null) where.push(sql`${films.year} > ${f.after}`);
	if (f.before !== null) where.push(sql`${films.year} < ${f.before}`);

	if (where.length) {
		// Structured request: tier A only, like shelves and browse.
		const rows = await db
			.select(summaryCols)
			.from(films)
			.where(and(visible(opts), ...where))
			.orderBy(posterFirst, asc(films.year), asc(films.id))
			.limit(MAX_CANDIDATES);
		for (const r of rows) found.set(r.id, toSummary(r, o.imageBase));
	}
	if (found.size < MAX_CANDIDATES) {
		// Title or person search reaches tier A and B.
		for (const s of await searchFilms(db, text, { ...opts, limit: MAX_CANDIDATES }))
			if (found.size < MAX_CANDIDATES && !found.has(s.id)) found.set(s.id, s);
	}

	const ids = [...found.keys()];
	const dirs = new Map<string, string[]>();
	if (ids.length) {
		const rows = await db
			.select({ filmId: credits.filmId, name: people.name })
			.from(credits)
			.innerJoin(people, eq(people.id, credits.personId))
			.where(and(inArray(credits.filmId, ids), eq(credits.role, 'director')))
			.orderBy(asc(credits.filmId), asc(people.name));
		for (const r of rows) dirs.set(r.filmId, [...(dirs.get(r.filmId) ?? []), r.name]);
	}
	const candidates = [...found.values()].map((s): Candidate => ({
		id: s.id,
		title: s.title,
		altTitles: s.titleEn && s.titleEn !== s.title ? [s.titleEn] : [],
		year: s.year,
		genres: s.genres,
		directors: dirs.get(s.id) ?? []
	}));
	return { candidates, films: found };
}
