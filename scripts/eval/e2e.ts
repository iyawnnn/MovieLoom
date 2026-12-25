// End-to-end evaluation: runs the real companion turn (retrieval, semantic query embedding, Workers AI, validation) for
// every case, carrying history, shown films and intent between turns like the browser does. Free-tier safe: an in-memory
// usage store (the shared ledger is not touched), a hard cap on model calls and a neuron meter from each response.
//   node --env-file=.env node_modules/tsx/dist/cli.mjs scripts/eval/e2e.ts <cases.json> <out.json> [--max-calls N] [--only H01,H02] [--mature=0] [--model <cf model id>]
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { sql } from 'drizzle-orm';
import { handleCompanion } from '../../src/routes/api/companion/handle';
import { connect } from '../ingest/lib';

const args = process.argv.slice(2);
const flag = (n: string) => args.find((a) => a.startsWith(`--${n}=`))?.split('=')[1];
const next = (n: string) => args[args.indexOf(`--${n}`) + 1];
const [casesPath, outPath] = args;
const maxCalls = Number(args.includes('--max-calls') ? next('max-calls') : 60);
const only = args.includes('--only') ? next('only').split(',') : null;
const mature = flag('mature') !== '0';
const model = args.includes('--model') ? next('model') : null;
// USD per million tokens (Cloudflare list, 2026-12-26) -> neurons at $0.011 per 1,000.
const USD: Record<string, [number, number]> = {
	'@cf/meta/llama-3.3-70b-instruct-fp8-fast': [0.293, 2.253],
	'@cf/google/gemma-4-26b-a4b-it': [0.1, 0.3],
	'@cf/openai/gpt-oss-20b': [0.2, 0.3],
	'@cf/meta/llama-4-scout-17b-16e-instruct': [0.27, 0.85],
	'@cf/zai-org/glm-4.7-flash': [0.0605, 0.4],
	'@cf/mistralai/mistral-small-3.1-24b-instruct': [0.351, 0.555]
};
const { CF_ACCOUNT_ID: cfAccount, CF_API_TOKEN: cfAuth } = process.env;
const db = connect();
const counters = new Map<string, number>();
const store = {
	get: (s: string, k: string) => Promise.resolve(counters.get(`${s}|${k}`) ?? 0),
	increment: (s: string, k: string, by: number) => {
		const v = (counters.get(`${s}|${k}`) ?? 0) + by;
		counters.set(`${s}|${k}`, v);
		return Promise.resolve(v);
	}
};
let calls = 0;
let neurons = 0;
const tokens = { in: 0, out: 0 };
const meteredFetch: typeof fetch = async (input, init) => {
	let url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
	const isChat = /\/ai\/run\/@cf\/(?!baai)/.test(url);
	if (isChat) {
		if (calls >= maxCalls) throw new Error('eval call cap reached');
		calls++;
		if (model) url = url.replace(/\/ai\/run\/@cf\/[^?]+/, `/ai/run/${model}`);
	}
	const res = await fetch(url, init);
	if (isChat) {
		const j = (await res
			.clone()
			.json()
			.catch(() => null)) as {
			result?: { usage?: { prompt_tokens?: number; completion_tokens?: number } };
		} | null;
		const u = j?.result?.usage;
		const m = url.match(/\/ai\/run\/(@cf\/[^?]+)/)?.[1] ?? '';
		const p = USD[m] ?? USD['@cf/meta/llama-3.3-70b-instruct-fp8-fast'];
		if (u) {
			tokens.in += u.prompt_tokens ?? 0;
			tokens.out += u.completion_tokens ?? 0;
			neurons +=
				((u.prompt_tokens ?? 0) * p[0] + (u.completion_tokens ?? 0) * p[1]) / 1e6 / 0.000011;
		}
	}
	return res;
};
const env = {
	db,
	store,
	limits: {
		enabled: true,
		dailyNeuronBudget: 1e9,
		reserveNeurons: 0,
		userTurnsPerDay: 1e6,
		ipTurnsPerDay: 1e6,
		callsPerMinute: 1e6
	},
	accountId: cfAccount,
	token: cfAuth,
	ipSecret: randomUUID(),
	fetch: meteredFetch
};
type Case = { id: string; category: string; turns: string[] };
const cases = (JSON.parse(readFileSync(casesPath, 'utf8')) as { cases: Case[] }).cases.filter(
	(c) => !only || only.includes(c.id)
);
const out: unknown[] = [];
for (const c of cases) {
	let history: { role: 'user' | 'assistant'; content: string }[] = [];
	let shown: string[] = [];
	let intent: Record<string, unknown> = {};
	let lastYears: number[] | undefined;
	const turns: unknown[] = [];
	for (const message of c.turns) {
		const t0 = Date.now();
		let reply;
		try {
			reply = await handleCompanion(env, {
				body: {
					message,
					history: history.slice(-4),
					shown,
					intent,
					...(lastYears?.length ? { lastYears } : {})
				},
				ip: '203.0.113.9',
				includeMature: mature
			});
		} catch (e) {
			turns.push({ message, error: String(e) });
			break;
		}
		const ids = reply.picks.map((p) => p.film.id);
		const leads = ids.length
			? (
					(await db.execute(
						sql`select film_id id, left(lead, 300) lead from film_text where film_id in (${sql.join(
							ids.map((i) => sql`${i}`),
							sql`, `
						)})`
					)) as unknown as { rows: { id: string; lead: string }[] }
				).rows
			: [];
		const lead = new Map(leads.map((l) => [l.id, l.lead]));
		turns.push({
			message,
			mode: reply.mode,
			why: reply.why ?? null,
			reply: reply.reply,
			hasMore: !!reply.hasMore,
			picks: reply.picks.map((p) => ({
				id: p.film.id,
				title: p.film.title,
				year: p.film.year,
				genres: p.film.genres,
				tier: (p.film as { tier?: string }).tier,
				reason: p.reason,
				lead: lead.get(p.film.id) ?? ''
			})),
			ms: Date.now() - t0
		});
		history = [
			...history,
			{ role: 'user', content: message },
			{ role: 'assistant', content: reply.reply }
		];
		shown = [...shown, ...ids];
		intent = reply.intent ?? {};
		lastYears = reply.picks
			.map((p) => p.film.year)
			.filter((y): y is number => typeof y === 'number');
	}
	out.push({ id: c.id, category: c.category, turns });
	console.log(c.id, c.turns.length, 'turns | calls', calls, '| neurons', neurons.toFixed(0));
}
writeFileSync(
	outPath,
	JSON.stringify(
		{ model: model ?? 'prod', mature, calls, neurons: Math.round(neurons), tokens, results: out },
		null,
		1
	)
);
console.log('done', { calls, neurons: Math.round(neurons), tokens });
process.exit(0);
