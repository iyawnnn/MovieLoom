// Spot-checks the ratings the app would display against TMDB's live API: a random sample of stored scores and vote counts.
// A score may drift a little between the day it was stored and today; a large gap, or a missing film, is a failure.
//   node --env-file=.env node_modules/tsx/dist/cli.mjs scripts/eval/verify-ratings.ts [sample size]
import { neon } from '@neondatabase/serverless';

const { DATABASE_URL, TMDB_READ_TOKEN } = process.env;
if (!DATABASE_URL || !TMDB_READ_TOKEN) throw new Error('env is not set');
const n = Number(process.argv[2] ?? 30);
const sql = neon(DATABASE_URL);
const rows = (await sql`
	select f.title_original as title, t.tmdb_id, t.vote_average, t.vote_count
	from film_tmdb t join films f on f.id = t.film_id
	where t.vote_count >= 5 and f.tier = 'A'
	order by random() limit ${n}`) as {
	title: string;
	tmdb_id: number;
	vote_average: number;
	vote_count: number;
}[];
let ok = 0;
const bad: string[] = [];
for (const r of rows) {
	const res = await fetch(`https://api.themoviedb.org/3/movie/${r.tmdb_id}`, {
		headers: { Authorization: `Bearer ${TMDB_READ_TOKEN}` }
	});
	const j = (await res.json().catch(() => null)) as {
		vote_average?: number;
		vote_count?: number;
	} | null;
	const dScore = Math.abs((j?.vote_average ?? 99) - Number(r.vote_average));
	const dVotes = Math.abs((j?.vote_count ?? 0) - r.vote_count) / Math.max(r.vote_count, 1);
	if (res.status === 200 && dScore <= 0.3 && dVotes <= 0.25) ok++;
	else
		bad.push(
			`${r.title}: stored ${r.vote_average}/${r.vote_count}, live ${j?.vote_average}/${j?.vote_count} (HTTP ${res.status})`
		);
}
console.log(
	`${ok}/${rows.length} within 0.3 points and 25% of the vote count of TMDB's live values`
);
for (const b of bad) console.log(' mismatch:', b);
