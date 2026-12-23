// Evidence for CP-04/05/06 from the live dev database: coverage counts and the benchmark tier check. Prints no secrets.
import { readFileSync } from 'node:fs';
import { connect } from '../ingest/lib';

const db = connect();
const rowsOf = async <T>(q: string) => {
	const res: unknown = await db.execute(q);
	return (res as { rows: T[] }).rows;
};
console.log(
	JSON.stringify(
		(
			await rowsOf<Record<string, unknown>>(`select
	(select count(*) from films) films,
	(select count(*) from films where imdb_id is not null) with_imdb,
	(select count(*) from films where trakt_id is not null) with_trakt_id,
	(select count(distinct film_id) from images where kind='poster') with_poster,
	(select count(distinct film_id) from images where kind='backdrop') with_backdrop,
	(select count(*) from images where blob_key is not null) image_rows,
	(select count(distinct film_id) from trailers where status='official') trailer_official,
	(select count(distinct film_id) from trailers where status='filmmaker') trailer_filmmaker,
	(select count(distinct film_id) from trailers where status='unverified') trailer_unverified_only_or_more,
	(select count(*) from films where tier='A') tier_a,
	(select count(*) from films where tier='B') tier_b,
	(select count(*) from films where tier='C') tier_c,
	(select count(*) from films where mature) mature,
	(select count(*) from films f where tier='A' and exists (select 1 from images i where i.film_id=f.id and kind='poster')) a_with_poster,
	(select count(*) from films f where tier='A' and exists (select 1 from trailers t where t.film_id=f.id and t.status in ('official','filmmaker'))) a_with_trailer,
	(select count(*) from films where tier='A' and exists (select 1 from unnest(genres) g where g ~* 'erotic|pornograph|sexploitation|softcore|hardcore|bomba|pink film')) adult_genre_in_a,
	(select count(*) from match_review where candidate->>'provider'='trakt') trakt_review`)
		)[0]
	)
);
const bench = readFileSync('data/benchmark-qids.csv', 'utf8')
	.trim()
	.split(/\r?\n/)
	.slice(1)
	.map((r) => r.split(','));
type F = { id: string; tier: string; mature: boolean; poster: boolean; trailer: boolean };
const all = await rowsOf<F>(`select id, tier, mature,
	exists (select 1 from images i where i.film_id=f.id and kind='poster') poster,
	exists (select 1 from trailers t where t.film_id=f.id and t.status in ('official','filmmaker')) trailer from films f`);
const byId = new Map(all.map((f) => [f.id, f]));
const tally = (pick: (id: string) => boolean) => {
	const t: Record<string, number> = { A: 0, B: 0, C: 0, absent: 0 };
	for (const [id, , qid] of bench) if (qid && pick(id)) t[byId.get(qid)?.tier ?? 'absent']++;
	return t;
};
console.log('benchmark PH tiers', JSON.stringify(tally((id) => id.startsWith('PH-'))));
console.log('benchmark INTL tiers', JSON.stringify(tally((id) => !id.startsWith('PH-'))));
const ph = bench
	.filter(([id, , q]) => id.startsWith('PH-') && q)
	.map(([, , q]) => byId.get(q))
	.filter((f): f is F => !!f);
console.log(
	'benchmark PH in DB',
	ph.length,
	'| A',
	ph.filter((f) => f.tier === 'A').length,
	'| A with poster',
	ph.filter((f) => f.tier === 'A' && f.poster).length,
	'| A with trailer',
	ph.filter((f) => f.tier === 'A' && f.trailer).length,
	'| mature',
	ph.filter((f) => f.mature).length
);
