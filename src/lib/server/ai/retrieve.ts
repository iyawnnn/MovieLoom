// Candidate retrieval for the companion: only films that exist in the catalog, from Wikidata-sourced columns.
// Trakt and YouTube data never enter here (SPEC FR-AI2): Candidate is built field by field from `films` and `credits`.
import { and, asc, eq, inArray, ne, sql, type SQL } from 'drizzle-orm';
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
}
export interface Retrieved {
	candidates: Candidate[];
	/** Display summaries of the same films, for the response. */
	films: Map<string, FilmSummary>;
	/** True when the candidates were chosen by genre, origin, era or a "similar to" anchor, so each already fits the request. */
	structured: boolean;
}

const QUOTED = /"([^"]{2,})"|\u201c([^\u201d]{2,})\u201d/;
// "Bare like" is left out on purpose: "I like scary movies" is a genre request, not a title.
const CUE =
	/\b(?:similar to|something like|movies? like|films? like|such as|parang|tulad ng|kagaya ng|gaya ng)\s+(.+)$/i;

/** The part of a sentence that names a film: a quoted span, else what follows "similar to" and friends. */
export function titleQuery(text: string): { query: string; similar: boolean } {
	const similar = CUE.test(text);
	const quoted = QUOTED.exec(text);
	if (quoted) return { query: (quoted[1] ?? quoted[2]).trim(), similar };
	const cue = CUE.exec(text);
	if (cue) return { query: cue[1].replace(/[?.!\s]+$/, '').trim(), similar };
	return { query: text, similar: false };
}

// A genre predicate: a word stem against the catalog's labels, or an exact label (taken from a film already found).
const genreLike = (stem: string) =>
	sql`exists (select 1 from unnest(${films.genres}) as g where g ilike ${'%' + stem + '%'})`;
const genreIs = (label: string) => sql`${label} = any(${films.genres})`;

export async function retrieveCandidates(
	db: Db,
	text: string,
	o: RetrieveOptions = {}
): Promise<Retrieved> {
	const prev = o.previousText ? parseQuery(o.previousText) : {};
	const f = parseQuery(text, prev);
	const opts = { includeMature: o.includeMature };
	const found = new Map<string, FilmSummary>();
	const title = titleQuery(text);

	// Genre predicates are any-of, but a film must match at least one, and the more it matches the earlier it ranks.
	let preds: SQL[] = f.genres.map(genreLike);
	let anchorId: string | null = null;
	if (!preds.length && title.similar) {
		// "Something like X": films that share X's genres, never X itself.
		const [anchor] = await searchFilms(db, title.query, { ...opts, limit: 1 });
		if (anchor) {
			anchorId = anchor.id;
			preds = anchor.genres.slice(0, 5).map(genreIs);
		}
	}

	const where: SQL[] = [];
	if (preds.length) where.push(sql`(${sql.join(preds, sql` or `)})`);
	if (anchorId) where.push(ne(films.id, anchorId));
	if (f.origin === 'PH') where.push(sql`'Philippines' = any(${films.countries})`);
	if (f.origin === 'INTL') where.push(sql`not ('Philippines' = any(${films.countries}))`);
	if (f.after !== null) where.push(sql`${films.year} > ${f.after}`);
	if (f.before !== null) where.push(sql`${films.year} < ${f.before}`);

	if (where.length) {
		// Structured request: tier A only, like shelves and browse.
		const matches = preds.map((p) => sql`(case when ${p} then 1 else 0 end)`);
		const order = [
			...(matches.length ? [sql`(${sql.join(matches, sql` + `)}) desc`] : []),
			posterFirst,
			asc(films.year),
			asc(films.id)
		];
		const rows = await db
			.select(summaryCols)
			.from(films)
			.where(and(visible(opts), ...where))
			.orderBy(...order)
			.limit(MAX_CANDIDATES);
		for (const r of rows) found.set(r.id, toSummary(r));
		// A title that holds a genre word ("Scary Movie") may be tier B, which only title search reaches. Such a hit is kept
		// only if it still has the requested genre and date: a trigram match on a whole sentence is noise, and it is how an
		// off-genre film could slip into a genre answer.
		if (f.genres.length && !f.origin && !anchorId)
			for (const s of await searchFilms(db, title.query, { ...opts, limit: MAX_CANDIDATES })) {
				const genreOk = s.genres.some((g) => f.genres.some((w) => g.toLowerCase().includes(w)));
				const yearOk =
					(f.after === null || (s.year !== null && s.year > f.after)) &&
					(f.before === null || (s.year !== null && s.year < f.before));
				if (found.size < MAX_CANDIDATES && genreOk && yearOk && !found.has(s.id))
					found.set(s.id, s);
			}
	} else {
		// Title or person search reaches tier A and B.
		for (const s of await searchFilms(db, title.query, { ...opts, limit: MAX_CANDIDATES }))
			found.set(s.id, s);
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
	return { candidates, films: found, structured: where.length > 0 };
}
