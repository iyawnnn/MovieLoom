// Candidate retrieval for the companion: only films that exist in the catalog, from Wikidata-sourced columns.
// Trakt and YouTube data never enter here (SPEC FR-AI2): Candidate is built field by field from `films` and `credits`.
import { and, asc, desc, eq, inArray, ne, notInArray, sql, type SQL } from 'drizzle-orm';
import { searchFilms } from '../catalog';
import { posterFirst, summaryCols, toSummary, visible } from '../catalog/common';
import { credits, films, people } from '../db/schema';
import type { Db } from '../db/types';
import { parseQuery } from '../reco/parse';
import type { FilmSummary } from '../../types';
import { MAX_CANDIDATES, type Candidate, type Match } from './companion';

export interface RetrieveOptions {
	/** The previous user message, so a follow-up ("something older") keeps its topic. */
	previousText?: string;
	lastYears?: number[];
	includeMature?: boolean;
}
export interface Retrieved {
	candidates: Candidate[];
	/** Display summaries of the same films, for the response. */
	films: Map<string, FilmSummary>;
	/** True when the candidates were chosen by genre, origin, era or a "similar to" anchor, so each already fits the request. */
	structured: boolean;
	/** What retrieval matched; the template fallback words its lead-in from this. */
	match: Match;
	/** Fixed "why" text for picks chosen through an anchor ("Related to X"); the model cannot know it. */
	reasons: Map<string, string>;
}

const QUOTED = /"([^"]{2,})"|\u201c([^\u201d]{2,})\u201d/;
// "Bare like" is left out on purpose: "I like scary movies" is a genre request, not a title.
const CUE =
	/\b(?:similar(?: movies?| films?)? to|something like|movies? like|films? like|such as|parang|tulad ng|kagaya ng|gaya ng)\s+(.+)$/i;

/** The part of a sentence that names a film: a quoted span, else what follows "similar to" and friends. */
export function titleQuery(text: string): { query: string; similar: boolean } {
	const similar = CUE.test(text);
	const quoted = QUOTED.exec(text);
	if (quoted) return { query: (quoted[1] ?? quoted[2]).trim(), similar };
	const cue = CUE.exec(text);
	if (cue) return { query: cue[1].replace(/[?.!\s]+$/, '').trim(), similar };
	return { query: text, similar: false };
}

const NEEDED = 10;
const norm = (s: string) =>
	s
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9 ]+/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
const hasPhrase = (text: string, phrase: string) => ` ${norm(text)} `.includes(` ${norm(phrase)} `);

/** The catalog film a "similar to X" request names. Strict: the title must appear in the request, never a fuzzy guess. */
async function resolveAnchor(db: Db, query: string, opts: { includeMature?: boolean }) {
	for (const s of await searchFilms(db, query, { ...opts, limit: 5 }))
		if ([s.title, s.titleEn].some((t) => t && norm(t).length >= 2 && hasPhrase(query, t))) return s;
	return null;
}

/** Words for what a filter matched ("horror", "Filipino", "1990s"): nothing the request did not say. */
function describe(f: ReturnType<typeof parseQuery>): string[] {
	const terms = [...f.genres];
	if (f.origin) terms.push(f.origin === 'PH' ? 'Filipino' : 'international');
	if (f.after !== null && f.before !== null && f.before - f.after === 11)
		terms.push(`${f.after + 1}s`);
	else {
		if (f.after !== null) terms.push(`after ${f.after}`);
		if (f.before !== null) terms.push(`before ${f.before}`);
	}
	return terms;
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
	const title = titleQuery(text);
	const prev = o.previousText && !title.similar ? parseQuery(o.previousText) : {};
	const f = parseQuery(text, title.similar ? {} : { ...prev, lastYears: o.lastYears });
	const opts = { includeMature: o.includeMature };
	const found = new Map<string, FilmSummary>();

	// "Something like X": X is a catalog film when its title is in the request. It beats genre words that sit inside the title.
	const anchor = title.similar ? await resolveAnchor(db, title.query, opts) : null;
	const reasons = new Map<string, string>();

	// Genre predicates are any-of, but a film must match at least one, and the more it matches the earlier it ranks.
	const preds: SQL[] = anchor ? anchor.genres.slice(0, 5).map(genreIs) : f.genres.map(genreLike);

	// The more of the wanted genres a film has, the earlier it ranks.
	const rank = sql`(${sql.join(
		preds.map((p) => sql`(case when ${p} then 1 else 0 end)`),
		sql` + `
	)})`;
	const where: SQL[] = [];
	if (f.origin === 'PH') where.push(sql`'Philippines' = any(${films.countries})`);
	if (f.origin === 'INTL') where.push(sql`not ('Philippines' = any(${films.countries}))`);
	if (f.after !== null) where.push(sql`${films.year} > ${f.after}`);
	if (f.before !== null) where.push(sql`${films.year} < ${f.before}`);

	if (anchor) {
		// The related-films graph first (tier A, never the anchor), best score first; shared genres only top it up.
		const edge = sql`from related r where r.film_id = ${anchor.id} and r.related_id = ${films.id}`;
		const rel = await db
			.select(summaryCols)
			.from(films)
			.where(and(visible(opts), ne(films.id, anchor.id), sql`exists (select 1 ${edge})`, ...where))
			.orderBy(desc(sql`(select max(r.score) ${edge})`), asc(films.id))
			.limit(MAX_CANDIDATES);
		for (const r of rel) {
			found.set(r.id, toSummary(r));
			reasons.set(r.id, `Related to ${anchor.title}`);
		}
		if (found.size < NEEDED && preds.length) {
			const more = await db
				.select(summaryCols)
				.from(films)
				.where(
					and(
						visible(opts),
						ne(films.id, anchor.id),
						sql`(${sql.join(preds, sql` or `)})`,
						found.size ? notInArray(films.id, [...found.keys()]) : undefined,
						...where
					)
				)
				.orderBy(desc(rank), posterFirst, asc(films.year), asc(films.id))
				.limit(NEEDED - found.size);
			for (const r of more) {
				found.set(r.id, toSummary(r));
				reasons.set(r.id, `Shares genres with ${anchor.title}`);
			}
		}
	} else if (!title.similar) {
		if (f.genres.length) where.unshift(sql`(${sql.join(preds, sql` or `)})`);
		if (where.length) {
			// Structured request: tier A only, like shelves and browse.
			const rows = await db
				.select(summaryCols)
				.from(films)
				.where(and(visible(opts), ...where))
				.orderBy(...(preds.length ? [desc(rank)] : []), posterFirst, asc(films.year), asc(films.id))
				.limit(MAX_CANDIDATES);
			for (const r of rows) found.set(r.id, toSummary(r));
			// A title that holds a genre word ("Scary Movie") may be tier B, which only title search reaches. Such a hit is kept
			// only if it still has the requested genre and date: a trigram match on a whole sentence is noise, and it is how an
			// off-genre film could slip into a genre answer.
			if (f.genres.length && !f.origin)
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
	let candidates = [...found.values()].map((s): Candidate => ({
		id: s.id,
		title: s.title,
		altTitles: s.titleEn && s.titleEn !== s.title ? [s.titleEn] : [],
		year: s.year,
		genres: s.genres,
		directors: dirs.get(s.id) ?? []
	}));
	const hit = (t: string) => t.length >= 2 && hasPhrase(title.query, t);
	let match: Match = anchor
		? { kind: 'anchor', title: anchor.title }
		: where.length
			? { kind: 'filter', terms: describe(f) }
			: candidates.some((c) => [c.title, ...c.altTitles, ...c.directors].some(hit))
				? { kind: 'title' }
				: { kind: 'loose' };
	if (match.kind === 'loose') {
		// Nothing was understood, so the fuzzy hits are offered as "well-regarded films": only rated (tier A) ones are.
		candidates = candidates.filter((c) => found.get(c.id)?.tier === 'A');
		for (const [id, s] of found) if (s.tier !== 'A') found.delete(id);
	}
	if (title.similar && !anchor) match = { kind: 'missing', title: title.query.slice(0, 80) };
	return { candidates, films: found, structured: !!anchor || where.length > 0, match, reasons };
}
