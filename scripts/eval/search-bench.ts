// Search benchmark (data/bench/search.json): rank of the expected film for each query, per viewer setting. Reads the
// database named in .env; writes nothing. Usage: pnpm script scripts/eval/search-bench.ts [--json out.json]
import { readFileSync, writeFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import { sql } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema.ts';
import { configureProviders } from '../../src/lib/server/providers.ts';
import { searchFilms } from '../../src/lib/server/catalog/search.ts';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
configureProviders({ tmdb: process.env.TMDB_ENABLED === 'true' });
const db = drizzle(neon(process.env.DATABASE_URL), { schema });
const bench = JSON.parse(readFileSync('data/bench/search.json', 'utf8')) as {
	cases: { c: string; q: string; e: [string, number][]; any?: boolean; loose?: boolean }[];
};
const outIdx = process.argv.indexOf('--json');

const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
async function resolve(title: string, year: number) {
	const r = await db.execute<{ id: string; tier: string; mature: boolean }>(sql`
		select id, tier, mature from films
		where abs(coalesce(year, 0) - ${year}) <= 1
		  and (lower(unaccent(title_original)) = ${norm(title)} or lower(unaccent(coalesce(title_en, ''))) = ${norm(title)}
		       or exists (select 1 from unnest(alt_titles) a where lower(unaccent(a)) = ${norm(title)}))
		limit 3`);
	return r.rows;
}

type Row = {
	c: string;
	q: string;
	state: string;
	rank: number | null;
	ms: number;
	mature?: boolean;
};
const modes = [['default', {}]] as const;
const results: Record<string, Row[]> = {};
for (const [mode, opts] of modes) {
	results[mode] = [];
	for (const k of bench.cases) {
		const exp = (await Promise.all(k.e.map(([t, y]) => resolve(t, y)))).flat();
		const t0 = Date.now();
		const hits = await searchFilms(db, k.q, { ...opts, limit: 10 });
		const ms = Date.now() - t0;
		const ids = hits.map((h) => h.id);
		const ranks = exp.map((x) => ids.indexOf(x.id)).filter((i) => i >= 0);
		let state: string;
		if (!k.e.length) state = hits.length ? 'false-hit' : 'ok-empty';
		else if (!exp.length) state = 'absent';
		else state = ranks.length ? 'found' : 'miss';
		results[mode].push({
			c: k.c,
			q: k.q,
			state,
			rank: ranks.length ? Math.min(...ranks) + 1 : null,
			ms,
			mature: exp.some((x) => x.mature)
		});
	}
}

for (const [mode] of modes) {
	const rows = results[mode];
	const present = rows.filter((r) => r.state === 'found' || r.state === 'miss');
	const found = present.filter((r) => r.state === 'found');
	const top1 = found.filter((r) => r.rank === 1).length;
	const top3 = found.filter((r) => r.rank! <= 3).length;
	const lat = rows.map((r) => r.ms).sort((a, b) => a - b);
	console.log(
		`\n== ${mode}: expected-present ${present.length}, found@10 ${found.length}, top1 ${top1}, top3 ${top3}, ` +
			`absent-from-catalog ${rows.filter((r) => r.state === 'absent').length}, ` +
			`p50 ${lat[Math.floor(lat.length / 2)]} ms, p95 ${lat[Math.floor(lat.length * 0.95)]} ms`
	);
	const cats = [...new Set(rows.map((r) => r.c))];
	for (const c of cats) {
		const g = rows.filter((r) => r.c === c);
		const gp = g.filter((r) => r.state === 'found' || r.state === 'miss');
		const gf = gp.filter((r) => r.state === 'found');
		console.log(
			`  ${c.padEnd(11)} present ${String(gp.length).padStart(2)} found ${String(gf.length).padStart(2)} top1 ${gf.filter((r) => r.rank === 1).length} absent ${g.filter((r) => r.state === 'absent').length}`
		);
	}
	console.log(
		'  misses:',
		rows
			.filter((r) => r.state === 'miss' || r.state === 'false-hit')
			.map((r) => `${r.q}${r.mature ? ' [mature]' : ''}`)
			.join(' | ') || 'none'
	);
	console.log(
		'  absent:',
		rows
			.filter((r) => r.state === 'absent')
			.map((r) => r.q)
			.join(' | ') || 'none'
	);
}
if (outIdx > 0) writeFileSync(process.argv[outIdx + 1], JSON.stringify(results, null, 1));
process.exit(0);
