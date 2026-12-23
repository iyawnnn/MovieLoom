// Prints row counts and the benchmark identity check against data/benchmark-qids.csv. No env values are printed.
import { readFileSync } from 'node:fs';
import { count } from 'drizzle-orm';
import * as s from '../../src/lib/server/db/schema';
import { norm } from '../../src/lib/server/ingest/match';
import { connect } from './lib';

const db = connect();
const tables = {
	films: s.films,
	people: s.people,
	credits: s.credits,
	series: s.series,
	seriesMembers: s.seriesMembers,
	canon: s.canon,
	matchReview: s.matchReview,
	jobRuns: s.jobRuns
};
for (const [name, t] of Object.entries(tables)) {
	const [{ n }] = await db.select({ n: count() }).from(t);
	console.log(`${name}: ${n}`);
}
const dup = await db.execute(
	`select (select count(*) - count(distinct (film_id, person_id, role)) from credits) as dup_credits,
	        (select count(*) - count(distinct id) from films) as dup_films`
);
console.log('duplicates', JSON.stringify((dup as { rows: unknown[] }).rows ?? dup));

const bench = readFileSync('data/benchmark-qids.csv', 'utf8')
	.trim()
	.split(/\r?\n/)
	.slice(1)
	.map((r) => r.split(','));
const curated = readFileSync('data/benchmark-curated.csv', 'utf8')
	.trim()
	.split(/\r?\n/)
	.slice(1)
	.map((r) => r.split(','));
const films = new Map((await db.select().from(s.films)).map((f) => [f.id, f]));
let equal = 0;
let titleAgrees = 0;
const mismatch: string[] = [];
const noQid: string[] = [];
for (const [id, , qid, imdb] of bench) {
	if (!qid) {
		noQid.push(id);
		continue;
	}
	const f = films.get(qid);
	// Identity holds when the stored film is the lab's QID, carries the lab's IMDb id, and (curated films) its year is within 1.
	// Title agreement is reported apart: Wikidata often labels a film in English where the curated list has the Tagalog title.
	const c = id.startsWith('PH-') ? curated[Number(id.split('-')[1]) - 1] : undefined;
	const titleOk =
		!c ||
		[f?.titleOriginal, f?.titleEn, f?.titleTl, ...(f?.altTitles ?? [])].some(
			(t) => t && norm(t) === norm(c[0])
		);
	const yearOk = !c || f?.year == null || Math.abs(f.year - Number(c[1])) <= 1;
	const imdbOk = !imdb || f?.imdbId === imdb;
	if (titleOk) titleAgrees++;
	if (f && imdbOk && yearOk) equal++;
	else
		mismatch.push(`${qid}${f ? '' : ' (missing)'}${imdbOk ? '' : ' imdb'}${yearOk ? '' : ' year'}`);
}
console.log(
	`benchmark identities equal: ${equal} of ${bench.length} (lab had no QID for ${noQid.length}: ${noQid.join(' ')}); title also equal: ${titleAgrees}`
);
console.log('mismatches:', mismatch.join('; ') || 'none');
