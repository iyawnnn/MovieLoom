// Widely documented films, picked by a measurable fact: how many Wikipedia language editions cover them (Wikidata
// sitelinks). No title list anywhere. Films with an adult genre label are dropped as they are read (runIngest
// `skipAdultGenres`; the same exclusion inside this query makes WDQS time out), and every film that comes in still goes
// through the usual evidence and tier rules before it can be shown.
import { runSparql, type SparqlOptions } from './wikidata';

const QID = /^Q\d+$/;

/** Film, and animated film: Wikidata files many cartoons under the second alone, so asking for "film" misses them. */
export function notableFilmsQuery(minLinks: number): string {
	if (!Number.isInteger(minLinks) || minLinks < 1 || minLinks > 400)
		throw new Error('notableFilmsQuery: minLinks must be an integer from 1 to 400');
	return `SELECT DISTINCT ?film ?links WHERE {
  VALUES ?class { wd:Q11424 wd:Q202866 }
  ?film wdt:P31 ?class; wikibase:sitelinks ?links.
  FILTER(?links >= ${minLinks})
} ORDER BY DESC(?links) ?film`;
}

/** Film ids with at least `minLinks` editions, most documented first. */
export async function notableFilmIds(
	minLinks: number,
	o: Omit<SparqlOptions, 'endpoint'>
): Promise<string[]> {
	const rows = await runSparql(notableFilmsQuery(minLinks), o);
	return rows.map((r) => r.film.value.split('/').pop() ?? '').filter((id) => QID.test(id));
}
