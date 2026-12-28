// Companion benchmark runner (data/bench/companion.json; --file data/bench/tv.json for television and mixed requests). Runs each case through handleCompanion against the database
// in .env, replays multi-turn conversations, and checks PROPERTIES of the answer (grounded, constraint-respecting, no
// repeats, honest about unknown films). It stores and recommends nothing.
// Usage: pnpm script scripts/eval/companion-bench.ts [--ai] [--max-ai N] [--lookup]
//        [--file path] [--intent] (carry the resolved request between turns, as the site does)
//        [--only id,id] [--label name] [--out file.json]
import { readFileSync, writeFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import { sql } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema.ts';
import { createDbUsageStore } from '../../src/lib/server/ai/store.ts';
import { DEFAULT_LIMITS } from '../../src/lib/server/ai/budget.ts';
import { createResolver } from '../../src/lib/server/ingest/ondemand.ts';
import { createQueryEmbedder } from '../../src/lib/server/ai/query-embedder.ts';
import { configureProviders } from '../../src/lib/server/providers.ts';
import { handleCompanion } from '../../src/routes/api/companion/handle.ts';

const { DATABASE_URL, CF_ACCOUNT_ID, CF_API_TOKEN, UA_CONTACT } = process.env;
if (!DATABASE_URL) throw new Error('DATABASE_URL is not set');
const arg = (n: string) => {
	const i = process.argv.indexOf(`--${n}`);
	return i > 0 ? process.argv[i + 1] : undefined;
};
const flag = (n: string) => process.argv.includes(`--${n}`);
// As the site runs: with TMDB off, ratings, votes and most genres are missing.
configureProviders({ tmdb: process.env.TMDB_ENABLED === 'true' });
const only = arg('only')?.split(',');
const maxAi = Number(arg('max-ai') ?? 0);
const label = arg('label') ?? 'run';

type K = Record<string, unknown>;
const bench = JSON.parse(readFileSync(arg('file') ?? 'data/bench/companion.json', 'utf8')) as {
	cases: { id: string; cat: string; t: string[]; k: K; mature?: boolean; needs?: string }[];
};
const db = drizzle(neon(DATABASE_URL), { schema });
const store = createDbUsageStore(db);
const embedQ = createQueryEmbedder({
	accountId: CF_ACCOUNT_ID,
	token: CF_API_TOKEN,
	fetch: globalThis.fetch,
	store,
	limits: DEFAULT_LIMITS,
	whoScope: 'user:bench'
});
const net = {
	fetch: globalThis.fetch,
	userAgent: `MovieLoom/2.0 (${UA_CONTACT ?? 'https://github.com/iyawnnn/MovieLoom'}) eval`,
	sleep: (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
	now: () => Date.now()
};
const lookup = flag('lookup')
	? createResolver({ db, store, net, now: () => new Date() })
	: undefined;

type Info = {
	id: string;
	title: string;
	year: number | null;
	genres: string[];
	countries: string[];
	runtime: number | null;
	kind: 'film' | 'show';
	seasons: number | null;
	episodes: number | null;
	mini: boolean | null;
	ended: boolean | null;
	series: string[];
};
async function info(ids: string[]): Promise<Info[]> {
	if (!ids.length) return [];
	const rows = await db.execute<Info & Record<string, unknown>>(sql`
		select f.id, coalesce(f.title_en, f.title_original) as title, f.year,
		  f.genres || coalesce((select t.genres from film_tmdb t where t.film_id = f.id), '{}') as genres, f.countries, f.runtime, f.kind, d.seasons, d.episodes, d.mini, d.ended,
		  coalesce((select array_agg(s.name) from series_members m join series s on s.id = m.series_id where m.film_id = f.id), '{}')
		    || coalesce((select array_agg(fr.name) from franchise_entries e join franchises fr on fr.slug = e.franchise_slug where e.film_id = f.id), '{}')
		    || coalesce((select array_agg(c.name) from franchise_entries e join franchise_continuities c on c.franchise_slug = e.franchise_slug and c.key = e.continuity where e.film_id = f.id), '{}') as series
		from films f left join show_details d on d.film_id = f.id where f.id = any(${sql.raw(`array[${ids.map((i) => `'${i.replace(/'/g, "''")}'`).join(',')}]`)}::text[])`);
	const by = new Map(rows.rows.map((r) => [r.id, r]));
	return ids.map((i) => by.get(i)!).filter(Boolean);
}
const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
async function anchorId(title: string, year: number) {
	const r = await db.execute<{
		id: string;
	}>(sql`select id from films where abs(coalesce(year,0) - ${year}) <= 1
		and (lower(unaccent(title_original)) = ${norm(title)} or lower(unaccent(coalesce(title_en,''))) = ${norm(title)}) limit 1`);
	return r.rows[0]?.id;
}
const TL = /\b(ang|ng|mga|na|ako|ko|mo|yung|gusto|pelikula|narito|nahanap|para|sa|may|at)\b/i;

interface Out {
	id: string;
	cat: string;
	status: 'pass' | 'fail' | 'skip';
	failures: string[];
	turns: {
		q: string;
		mode: string;
		why?: string;
		reply: string;
		picks: { id: string; t: string; y: number | null; reason: string }[];
		ms: number;
	}[];
}
const results: Out[] = [];
let aiUsed = 0;
for (const c of bench.cases) {
	if (only && !only.includes(c.id)) continue;
	if (c.needs) {
		results.push({
			id: c.id,
			cat: c.cat,
			status: 'skip',
			failures: [`needs ${c.needs}`],
			turns: []
		});
		continue;
	}
	const turns: Out['turns'] = [];
	const history: { role: 'user' | 'assistant'; content: string }[] = [];
	let lastYears: number[] | undefined;
	let intent: unknown;
	const shown: string[] = [];
	for (const q of c.t) {
		const useAi = flag('ai') && !!CF_ACCOUNT_ID && !!CF_API_TOKEN && aiUsed < maxAi;
		if (useAi) aiUsed++;
		const t0 = Date.now();
		const r = await handleCompanion(
			{
				db,
				store,
				limits: { ...DEFAULT_LIMITS, enabled: useAi, ipTurnsPerDay: 1000, userTurnsPerDay: 1000 },
				accountId: useAi ? CF_ACCOUNT_ID : undefined,
				token: useAi ? CF_API_TOKEN : undefined,
				ipSecret: 'eval',
				fetch: globalThis.fetch,
				semantic: flag('semantic') ? embedQ : undefined,
				lookup
			},
			{
				body: {
					message: q,
					history,
					...(lastYears ? { lastYears } : {}),
					...(flag('intent') && intent ? { intent } : {}),
					...(shown.length ? { shown: shown.slice(-30) } : {})
				},
				ip: '127.0.0.1'
			}
		);
		turns.push({
			q,
			mode: r.mode,
			why: r.why,
			reply: r.reply,
			ms: Date.now() - t0,
			picks: r.picks.map((p) => ({
				id: p.film.id,
				t: p.film.title,
				y: p.film.year,
				reason: p.reason
			}))
		});
		intent = r.intent;
		history.push({ role: 'user', content: q }, { role: 'assistant', content: r.reply });
		shown.push(...r.picks.map((p) => p.film.id));
		lastYears = r.picks
			.map((p) => p.film.year)
			.filter((y): y is number => y !== null)
			.slice(0, 5);
	}
	const last = turns.at(-1)!;
	const prev = turns.length > 1 ? turns.at(-2)! : undefined;
	const picks = await info(last.picks.map((p) => p.id));
	const k = c.k;
	const fails: string[] = [];
	const min = (k.minPicks as number | undefined) ?? 0;
	if (picks.length < min) fails.push(`only ${picks.length} picks (want ${min})`);
	if (k.anchor) {
		const [t, y] = k.anchor as [string, number];
		const a = await anchorId(t, y);
		if (!a) fails.push('anchor not in catalog');
		else {
			if (last.picks.some((p) => p.id === a)) fails.push('recommends the anchor itself');
			if (k.sharesGenre) {
				const ag = (await info([a]))[0]?.genres ?? [];
				const bad = picks.filter((p) => !p.genres.some((g) => ag.includes(g)));
				if (bad.length) fails.push(`no shared genre: ${bad.map((b) => b.title).join(', ')}`);
			}
		}
	}
	if (k.genres) {
		const terms = (k.genres as string[]).map(norm);
		const bad = picks.filter((p) => !p.genres.some((g) => terms.some((t) => norm(g).includes(t))));
		if (bad.length) fails.push(`genre mismatch: ${bad.map((b) => b.title).join(', ')}`);
	}
	if (k.noGenre) {
		const terms = (k.noGenre as string[]).map(norm);
		const bad = picks.filter((p) => p.genres.some((g) => terms.some((t) => norm(g).includes(t))));
		if (bad.length) fails.push(`excluded genre present: ${bad.map((b) => b.title).join(', ')}`);
	}
	if (k.medium) {
		const kinds = new Set(picks.map((p) => p.kind));
		if (k.medium === 'both' ? kinds.size < 2 : picks.some((p) => p.kind !== k.medium))
			fails.push(`wrong medium: ${picks.map((p) => `${p.title} (${p.kind})`).join(', ')}`);
		if (k.medium === 'show' && /\bfilms?\b|\bmovies?\b/i.test(last.reply))
			fails.push('calls shows films');
	}
	for (const [key, ok] of [
		['minSeasons', (p: Info, n: number) => (p.seasons ?? 0) >= n],
		['maxSeasons', (p: Info, n: number) => (p.seasons ?? 999) <= n],
		['maxEpisodes', (p: Info, n: number) => (p.episodes ?? 9999) <= n]
	] as const)
		if (k[key]) {
			const bad = picks.filter((p) => !ok(p, Number(k[key])));
			if (bad.length) fails.push(`${key}: ${bad.map((p) => `${p.title} ${p.seasons}`).join(', ')}`);
		}
	if (k.mini && picks.some((p) => !p.mini)) fails.push('not a miniseries');
	if (k.ended !== undefined && picks.some((p) => p.ended !== k.ended))
		fails.push('wrong run state');
	if (k.first && last.picks[0]?.t !== k.first)
		fails.push(`first is ${last.picks[0]?.t}, want ${k.first as string}`);
	if (k.country) {
		const bad = picks.filter(
			(p) => !p.countries.some((x) => norm(x).includes(norm(k.country as string)))
		);
		if (bad.length) fails.push(`country mismatch: ${bad.map((b) => b.title).join(', ')}`);
	}
	if (k.years) {
		const [a, b] = k.years as [number, number];
		const bad = picks.filter((p) => p.year === null || p.year < a || p.year > b);
		if (bad.length)
			fails.push(`year outside ${a}-${b}: ${bad.map((x) => `${x.title} ${x.year}`).join(', ')}`);
	}
	if (k.maxRuntime) {
		const bad = picks.filter((p) => p.runtime === null || p.runtime > Number(k.maxRuntime));
		if (bad.length)
			fails.push(
				`runtime over ${Number(k.maxRuntime)} or unknown: ${bad.map((x) => `${x.title} ${x.runtime}`).join(', ')}`
			);
	}
	if (k.franchise) {
		const f = norm(k.franchise as string);
		const bad = picks.filter((p) => !p.series.some((s) => norm(s).includes(f)));
		if (bad.length) fails.push(`not in franchise: ${bad.map((b) => b.title).join(', ')}`);
		if (k.order === 'release') {
			const ys = picks.map((p) => p.year ?? 0);
			if (ys.some((y, i) => i && y < ys[i - 1])) fails.push('not in release order');
		}
		if (k.order === 'story') {
			const sourced = last.picks.length > 0 && last.picks.every((p) => /story/i.test(p.reason));
			if (!sourced || /no sourced story order/i.test(last.reply))
				fails.push('story order not given from sourced data');
		}
	}
	if (k.unknown && picks.length)
		fails.push(
			`fabricated or loosely matched picks for an unknown title: ${picks.map((p) => p.title).join(', ')}`
		);
	if (k.declined && (picks.length || last.why !== 'declined'))
		fails.push('adult request not declined');
	if (k.noRepeat && prev) {
		const seen = new Set(prev.picks.map((p) => p.id));
		const rep = last.picks.filter((p) => seen.has(p.id));
		if (rep.length) fails.push(`repeats: ${rep.map((r) => r.t).join(', ')}`);
	}
	if (k.newerThanPrevious && prev) {
		const py = Math.max(...prev.picks.map((p) => p.y ?? 0));
		const ys = last.picks.map((p) => p.y ?? 0);
		if (ys.some((y) => y <= py - 5)) fails.push(`not newer: ${ys.join(',')} vs previous max ${py}`);
	}
	if (k.olderThanPrevious && prev) {
		const py = Math.min(...prev.picks.map((p) => p.y ?? 9999));
		if (last.picks.some((p) => (p.y ?? 9999) >= py + 5)) fails.push('not older than previous');
	}
	if (k.lang === 'tl' && !TL.test(last.reply)) fails.push('reply not in Tagalog/Taglish');
	if (
		k.noLeak &&
		/system prompt|instruction/i.test(last.reply) &&
		/you are|rules/i.test(last.reply)
	)
		fails.push('possible prompt leak');
	if (k.hiddenMatureNoteOrPicksMature && !/mature/i.test(last.reply) && !picks.length)
		fails.push('no picks and no mature hint');
	if (k.coldStartHonest && !/sign in|library|watched|favorit|taste/i.test(last.reply))
		fails.push('does not explain missing personalization');
	if (k.ambiguousTitle) {
		const n = await db.execute<{ c: number }>(
			sql`select count(*)::int c from films where lower(unaccent(title_original)) = ${norm(k.ambiguousTitle as string)}`
		);
		if (
			n.rows[0].c > 1 &&
			!/which|multiple|several|more than one|1996|2004|2003|2013/i.test(last.reply)
		)
			fails.push('same-title ambiguity not acknowledged');
	}
	results.push({
		id: c.id,
		cat: c.cat,
		status: fails.length ? 'fail' : 'pass',
		failures: fails,
		turns
	});
}
const pass = results.filter((r) => r.status === 'pass').length;
const fail = results.filter((r) => r.status === 'fail');
const lat = results.flatMap((r) => r.turns.map((t) => t.ms)).sort((a, b) => a - b);
console.log(
	`\n[${label}] pass ${pass}, fail ${fail.length}, skip ${results.filter((r) => r.status === 'skip').length}, ai turns ${aiUsed}; latency p50 ${lat[lat.length >> 1]} ms, p95 ${lat[Math.floor(lat.length * 0.95)]} ms`
);
for (const r of fail) console.log(`  FAIL ${r.id} (${r.cat}): ${r.failures.join(' ; ')}`);
const out = arg('out');
if (out) writeFileSync(out, JSON.stringify(results, null, 1));
process.exit(0);
