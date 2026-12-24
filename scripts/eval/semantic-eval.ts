// Compares label retrieval, pure embedding search and a hybrid on descriptive requests (data/bench/semantic.json).
//   prepare: node --env-file=.env node_modules/tsx/dist/cli.mjs scripts/eval/semantic-eval.ts prepare
//     writes data/bench/results/semantic-blind.json (shuffled films per query, no strategy names) and semantic-key.json
//   score:   ... semantic-eval.ts score data/bench/results/semantic-judged.json
//     judged file: [{ q: number, film: string, rel: 0|1|2 }]
import { readFileSync, writeFileSync } from 'node:fs';
import { sql } from 'drizzle-orm';
import { embed } from '../../src/lib/server/ai/embed';
import { retrieveCandidates } from '../../src/lib/server/ai/retrieve';
import { semanticSearch } from '../../src/lib/server/catalog/semantic';
import { connect, need } from '../ingest/lib';

const db = connect();
const queries = (
	JSON.parse(readFileSync('data/bench/semantic.json', 'utf8')) as { queries: string[] }
).queries;
const K = 5;
const out = (n: string) => `data/bench/results/${n}.json`;

async function vec(text: string): Promise<number[]> {
	const [v] = await embed(
		{ accountId: need('CF_ACCOUNT_ID'), token: need('CF_API_TOKEN'), fetch },
		[text]
	);
	return v;
}
const shuffle = <T>(a: T[], seed: number) => {
	const r = [...a];
	let s = seed;
	for (let i = r.length - 1; i > 0; i--) {
		s = (s * 1664525 + 1013904223) % 4294967296;
		const j = s % (i + 1);
		[r[i], r[j]] = [r[j], r[i]];
	}
	return r;
};

if (process.argv[2] === 'prepare') {
	const blind: { q: number; text: string; films: Record<string, unknown>[] }[] = [];
	const key: Record<number, Record<string, string[]>> = {};
	for (const [qi, text] of queries.entries()) {
		const v = await vec(text);
		const sem = await semanticSearch(db, v, { limit: 40 });
		const label = await retrieveCandidates(db, text, {});
		const hybrid = [...sem]
			.map((h) => ({ ...h, score: h.sim + 0.015 * Math.min(Math.log(1 + h.notable), 7) }))
			.sort((a, b) => b.score - a.score);
		const picks = {
			label: label.candidates.slice(0, K).map((c) => c.id),
			semantic: sem.slice(0, K).map((h) => h.film.id),
			hybrid: hybrid.slice(0, K).map((h) => h.film.id)
		};
		key[qi] = picks;
		const ids = [...new Set(Object.values(picks).flat())];
		const info = (await db.execute(sql`
			select f.id, coalesce(f.title_en, f.title_original) as title, f.year, f.genres, left(t.lead, 420) as lead
			from films f left join film_text t on t.film_id = f.id
			where f.id = any(${sql.raw(`array[${ids.map((i) => `'${i}'`).join(',')}]::text[]`)})`)) as {
			rows: { id: string; title: string; year: number; genres: string[]; lead: string | null }[];
		};
		blind.push({ q: qi, text, films: shuffle(info.rows, qi + 7) });
	}
	writeFileSync(out('semantic-blind'), JSON.stringify(blind, null, 1));
	writeFileSync(out('semantic-key'), JSON.stringify(key));
	console.log(`wrote blind set for ${blind.length} queries`);
} else {
	const judged = JSON.parse(readFileSync(process.argv[3], 'utf8')) as {
		q: number;
		film: string;
		rel: number;
	}[];
	const key = JSON.parse(readFileSync(out('semantic-key'), 'utf8')) as Record<
		string,
		Record<string, string[]>
	>;
	const rel = new Map(judged.map((j) => [`${j.q}:${j.film}`, j.rel]));
	const stats: Record<string, { sum: number; n: number; good: number; empty: number }> = {};
	for (const [q, picks] of Object.entries(key))
		for (const [name, ids] of Object.entries(picks)) {
			const s = (stats[name] ??= { sum: 0, n: 0, good: 0, empty: 0 });
			if (!ids.length) s.empty++;
			for (const id of ids) {
				const r = rel.get(`${q}:${id}`) ?? 0;
				s.sum += r;
				s.n++;
				if (r === 2) s.good++;
			}
		}
	for (const [name, s] of Object.entries(stats))
		console.log(
			`${name.padEnd(9)} mean relevance ${(s.sum / Math.max(s.n, 1)).toFixed(2)}/2 over ${s.n} picks, fully relevant ${s.good}, queries with no picks ${s.empty}`
		);
}
process.exit(0);
