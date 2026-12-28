// End-to-end evaluation: runs the real companion turn (retrieval, semantic query embedding, Workers AI, validation) for
// every case, carrying history, shown films and intent between turns like the browser does. Free-tier safe: an in-memory
// usage store (the shared ledger is not touched), a hard cap on model calls and a neuron meter from each response.
// A case may name a mode ("film" or "show"), and a turn "@more" or "@different" presses the page's button. --catalog answers without the
// model (free but for query embeddings, which are kept in data/bench/results/embeddings.json). Cases run four at a time.
//   pnpm script scripts/eval/e2e.ts <cases.json> <out.json> [--catalog] [--max-calls N] [--max-neurons N] [--only H01,H02] [--user <id>] [--model <cf model id>]
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { followUp } from '../../src/lib/follow-up';
import { embed } from '../../src/lib/server/ai/embed';
import { configureProviders } from '../../src/lib/server/providers';
import { handleCompanion } from '../../src/routes/api/companion/handle';
import type { CompanionReply } from '../../src/routes/api/companion/types';
import { connect } from '../ingest/lib';

const args = process.argv.slice(2);
const next = (n: string) => args[args.indexOf(`--${n}`) + 1];
const [casesPath, outPath] = args;
const maxCalls = Number(args.includes('--max-calls') ? next('max-calls') : 60);
const maxNeurons = args.includes('--max-neurons') ? Number(next('max-neurons')) : Infinity;
const only = args.includes('--only') ? next('only').split(',') : null;
const catalog = args.includes('--catalog');
const userId = args.includes('--user') ? next('user') : undefined;
configureProviders({ tmdb: process.env.TMDB_ENABLED === 'true' });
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
let pending = 0;
/** Why the model was asked again. */
const retries: string[] = [];
const tokens = { in: 0, out: 0 };
const meteredFetch: typeof fetch = async (input, init) => {
	let url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
	const isChat = /\/ai\/run\/@cf\/(?!baai)/.test(url);
	if (isChat) {
		if (calls >= maxCalls) throw new Error('eval call cap reached');
		// Calls still running are counted at twice the usual cost, so side-by-side cases cannot pass the cap together.
		if (neurons + (pending + 1) * 150 > maxNeurons) throw new Error('eval neuron cap reached');
		calls++;
		pending++;
		const last = (
			JSON.parse(init?.body as string) as { messages: { content: string }[] }
		).messages.at(-1)!;
		if (/^Your last answer was rejected|^CATALOG already fits/.test(last.content))
			retries.push(last.content.slice(0, 200));
		if (model) url = url.replace(/\/ai\/run\/@cf\/[^?]+/, `/ai/run/${model}`);
	}
	const res = await fetch(url, init).finally(() => {
		if (isChat) pending--;
	});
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
const VECTORS = 'data/bench/results/embeddings.json';
const vectors = (existsSync(VECTORS) ? JSON.parse(readFileSync(VECTORS, 'utf8')) : {}) as Record<
	string,
	number[]
>;
const env = {
	db,
	store,
	limits: {
		enabled: !catalog,
		dailyNeuronBudget: 1e9,
		reserveNeurons: 0,
		userTurnsPerDay: 1e6,
		ipTurnsPerDay: 1e6,
		callsPerMinute: 1e6
	},
	accountId: cfAccount,
	token: cfAuth,
	ipSecret: randomUUID(),
	fetch: meteredFetch,
	semantic: async (text: string) => {
		const key = text.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 300);
		return (vectors[key] ??= (
			await embed({ accountId: cfAccount!, token: cfAuth!, fetch }, [key])
		)[0]);
	}
};
type Case = { id: string; mode?: 'film' | 'show'; turns: string[] };
const cases = (JSON.parse(readFileSync(casesPath, 'utf8')) as { cases: Case[] }).cases.filter(
	(c) => !only || only.includes(c.id)
);
async function run(c: Case) {
	const said: {
		role: 'user' | 'assistant';
		text: string;
		sent?: string;
		reply?: CompanionReply;
	}[] = [];
	const turns: unknown[] = [];
	for (const step of c.turns) {
		const press = step === '@more' ? 'more' : step === '@different' ? 'six more' : null;
		const message = press ? followUp(said, press) : step;
		const last = said.at(-1)?.reply;
		const t0 = Date.now();
		const before = calls;
		let reply: CompanionReply;
		try {
			reply = await handleCompanion(env, {
				body: {
					message,
					history: said.slice(-4).map((t) => ({ role: t.role, content: t.text.slice(0, 480) })),
					shown: said.flatMap((t) => t.reply?.picks.map((p) => p.film.id) ?? []),
					intent: last?.intent ?? {},
					...(c.mode ? { mode: c.mode } : {}),
					lastYears: (last?.picks ?? []).flatMap((p) => (p.film.year === null ? [] : [p.film.year]))
				},
				ip: '203.0.113.9',
				userId
			});
		} catch (e) {
			turns.push({ step, message, error: String(e) });
			break;
		}
		const ms = Date.now() - t0;
		said.push(
			{ role: 'user', text: message, ...(press ? { sent: message } : {}) },
			{ role: 'assistant', text: reply.reply, reply }
		);
		turns.push({
			step,
			message,
			ms,
			// With cases side by side a button press is charged only when it alone asked the model.
			ai: reply.mode === 'ai' || (calls > before && reply.mode !== 'catalog'),
			mode: reply.mode,
			why: reply.why ?? null,
			switchTo: reply.switchTo ?? null,
			reply: reply.reply,
			hasMore: !!reply.hasMore,
			intent: reply.intent,
			picks: reply.picks.map((p) => ({
				id: p.film.id,
				kind: p.film.kind,
				title: p.film.title,
				year: p.film.year,
				reason: p.reason,
				overview: p.overview
			}))
		});
	}
	console.log(c.id, turns.map((t) => (t as { ms?: number }).ms).join(' '), 'ms, calls', calls);
	return { id: c.id, mode: c.mode, turns };
}
const results: Awaited<ReturnType<typeof run>>[] = new Array(cases.length) as never;
let at = 0;
await Promise.all(
	Array.from({ length: 4 }, async () => {
		while (at < cases.length) {
			const i = at++;
			results[i] = await run(cases[i]);
		}
	})
);
writeFileSync(VECTORS, JSON.stringify(vectors));
const ms = results
	.flatMap((r) => (r.turns as { ms?: number }[]).map((t) => t.ms ?? 0))
	.sort((x, y) => x - y);
const summary = {
	model: catalog ? 'catalog only' : (model ?? 'prod'),
	calls,
	neurons: Math.round(neurons),
	tokens,
	retries,
	p50: ms[ms.length >> 1],
	p95: ms[Math.floor(ms.length * 0.95)]
};
writeFileSync(outPath, JSON.stringify({ ...summary, results }, null, 1));
console.log('done', summary);
