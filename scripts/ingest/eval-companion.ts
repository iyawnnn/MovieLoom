// Small LIVE eval of the companion against Workers AI and the dev database (read-only on films).
// Hard cap: 12 provider calls (6 prompts, at most one repair retry each). Never prints credentials.
// Usage: node --env-file=.env node_modules/tsx/dist/cli.mjs scripts/ingest/eval-companion.ts
import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import { sql } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema.ts';
import { askCompanion } from '../../src/lib/server/ai/workers-ai.ts';
import { detectLang, languageOk, type Candidate } from '../../src/lib/server/ai/companion.ts';
import { createBudget, DEFAULT_LIMITS } from '../../src/lib/server/ai/budget.ts';
import { createDbUsageStore } from '../../src/lib/server/ai/store.ts';

const { DATABASE_URL, CF_ACCOUNT_ID, CF_API_TOKEN } = process.env;
if (!DATABASE_URL || !CF_ACCOUNT_ID || !CF_API_TOKEN) throw new Error('missing env');
const db = drizzle(neon(DATABASE_URL), { schema });
const store = createDbUsageStore(db);
const budget = createBudget(store, { ...DEFAULT_LIMITS, ipTurnsPerDay: 100 });
const day = new Date().toISOString().slice(0, 10);

const MAX_CALLS = 12;
let calls = 0;
const limited: typeof fetch = (input, init) => {
	if (calls >= MAX_CALLS) return Promise.reject(new Error('call cap reached'));
	calls++;
	return fetch(input, init);
};

// [prompt, genre stem to sample candidates from]
const PROMPTS: Array<[string, string]> = [
	['Recommend a good drama film please', 'drama'],
	['I want a funny movie, something light', 'comedy'],
	['Tell me about a thriller I should watch', 'thriller'],
	['Gusto ko ng nakakaiyak na pelikula, yung mga drama', 'drama'],
	['Ano ang magandang komedya na pwede kong panoorin ngayon?', 'comedy'],
	['Pwede bang mag-recommend ng horror na movie? Yung nakakatakot talaga', 'horror']
];

async function candidatesFor(stem: string): Promise<Candidate[]> {
	const rows = await db.execute(sql`
		select f.id, f.title_original, f.title_en, f.year, f.genres,
		  coalesce((select array_agg(p.name) from credits c join people p on p.id = c.person_id
		    where c.film_id = f.id and c.role = 'director'), '{}') as directors
		from films f
		where f.tier <> 'C' and f.mature = false
		  and exists (select 1 from unnest(f.genres) g where g ilike ${'%' + stem + '%'})
		order by md5(f.id) limit 12`);
	return rows.rows.map((r) => ({
		id: String(r.id),
		title: String(r.title_original),
		altTitles:
			typeof r.title_en === 'string' && r.title_en !== r.title_original ? [r.title_en] : [],
		year: (r.year as number | null) ?? null,
		genres: r.genres as string[],
		directors: r.directors as string[]
	}));
}

const before = await store.get('neurons', day);
const out: unknown[] = [];
let valid = 0,
	ai = 0,
	picksTotal = 0,
	picksGrounded = 0,
	langOk = 0,
	langTotal = 0;
const latencies: number[] = [];
for (const [text, stem] of PROMPTS) {
	const cands = await candidatesFor(stem);
	if (!cands.length) {
		out.push({ text, skipped: 'no candidates in dev DB' });
		continue;
	}
	const r = await budget.reserve({ ipHash: 'eval' });
	if (!r.ok) {
		out.push({ text, denied: r.reason });
		continue;
	}
	const t0 = performance.now();
	const res = await askCompanion({
		accountId: CF_ACCOUNT_ID,
		token: CF_API_TOKEN,
		fetch: limited,
		history: [],
		userText: text,
		candidates: cands
	});
	const ms = Math.round(performance.now() - t0);
	await budget.reconcile(r.ticket, res);
	if (res.quotaExhausted) await budget.tripBreaker();
	latencies.push(ms);
	if (res.usedAi) {
		ai++;
		valid++;
		picksTotal += res.answer.picks.length;
		picksGrounded += res.answer.picks.filter((p) => cands.some((c) => c.id === p.id)).length;
	}
	langTotal++;
	if (languageOk(detectLang(text), res.answer.reply)) langOk++;
	out.push({
		text,
		lang: detectLang(text),
		usedAi: res.usedAi,
		ms,
		neurons: Number(res.spent.toFixed(2)),
		unknown: res.unknownAttempts,
		quota: res.quotaExhausted,
		reply: res.answer.reply,
		picks: res.answer.picks.map(
			(p) => cands.find((c) => c.id === p.id)?.title ?? `NOT IN SET ${p.id}`
		)
	});
}
const after = await store.get('neurons', day);
console.log(JSON.stringify(out, null, 1));
console.log(
	JSON.stringify(
		{
			providerCalls: calls,
			aiAnswers: ai,
			validJsonAnswers: valid,
			promptsRun: langTotal,
			picks: picksTotal,
			picksGrounded,
			replyLanguageOk: langOk,
			latencyMs: latencies,
			neuronsRecordedInUsage: Number((after - before).toFixed(2)),
			dayTotalNeurons: Number(after.toFixed(2))
		},
		null,
		1
	)
);
