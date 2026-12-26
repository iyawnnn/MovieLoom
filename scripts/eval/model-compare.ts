// Controlled comparison of Workers AI text models: every model gets the SAME retrieved candidates and the SAME messages for each
// prompt (one call, no retry), and is scored by the app's own validator (JSON shape, grounded titles and years, unverified
// claims, invented ratings). Spends neurons: a hard cap stops the run. TMDB data is read as the app does with the switch on.
//   node --env-file=.env node_modules/tsx/dist/cli.mjs scripts/eval/model-compare.ts <queries.json> <out.json> [--cap N] [--models a,b,c]
import { readFileSync, writeFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import * as schema from '../../src/lib/server/db/schema.ts';
import { verifiedLines } from '../../src/lib/server/ai/claims.ts';
import {
	boundCandidates,
	buildMessages,
	companionSchema,
	validate
} from '../../src/lib/server/ai/companion.ts';
import { retrieveCandidates } from '../../src/lib/server/ai/retrieve.ts';
import { configureProviders } from '../../src/lib/server/providers.ts';

const { DATABASE_URL, CF_ACCOUNT_ID, CF_API_TOKEN } = process.env;
if (!DATABASE_URL || !CF_ACCOUNT_ID || !CF_API_TOKEN) throw new Error('env is not set');
const args = process.argv.slice(2);
const [qFile, outFile] = args;
const flag = (n: string) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
const cap = Number(flag('--cap') ?? 2500);
// Neurons per million input / output tokens, Cloudflare pricing page (dateModified 2026-12-23).
const PRICE: Record<string, [number, number]> = {
	'@cf/meta/llama-3.3-70b-instruct-fp8-fast': [26668, 204805],
	'@cf/meta/llama-4-scout-17b-16e-instruct': [24545, 77273],
	'@cf/mistralai/mistral-small-3.1-24b-instruct': [31876, 50488],
	'@cf/google/gemma-4-26b-a4b-it': [9091, 27273],
	'@cf/openai/gpt-oss-20b': [18182, 27273],
	'@cf/openai/gpt-oss-120b': [31818, 68182],
	'@cf/zai-org/glm-4.7-flash': [5500, 36400],
	'@cf/ibm-granite/granite-4.0-h-micro': [1542, 10158],
	'@cf/meta/llama-3.1-8b-instruct-fp8-fast': [4119, 34868]
};
const models = (flag('--models')?.split(',') ?? Object.keys(PRICE).slice(0, 4)).filter(
	(m) => PRICE[m]
);
configureProviders({ tmdb: true });
const db = drizzle(neon(DATABASE_URL), { schema });
const queries = (JSON.parse(readFileSync(qFile, 'utf8')) as (string | string[])[]).map((q) =>
	Array.isArray(q) ? q[0] : q
);

let spent = 0;
const rows: unknown[] = [];
for (const q of queries) {
	const r = await retrieveCandidates(db, q, {});
	const candidates = boundCandidates(r.candidates);
	if (!candidates.length) continue;
	const verified = {
		milder: !!r.intent.milder && !r.notes.some((n) => n.kind === 'milder_unverified'),
		noSupernatural: !!r.intent.excludeGenres?.includes('supernatural'),
		twist: !!r.intent.concepts?.includes('plot_twist')
	};
	const messages = buildMessages({
		history: [],
		userText: q,
		candidates,
		anchor: r.match.kind === 'anchor' ? r.match.title : undefined,
		avoid: [...(r.intent.excludeGenres ?? []), ...(r.intent.excludeTerms ?? [])],
		verified: verifiedLines(verified)
	});
	for (const model of models) {
		if (spent >= cap) break;
		const t0 = Date.now();
		const res = await fetch(
			`https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/ai/run/${model}`,
			{
				method: 'POST',
				headers: { Authorization: `Bearer ${CF_API_TOKEN}`, 'Content-Type': 'application/json' },
				body: JSON.stringify({
					messages,
					max_tokens: 350,
					temperature: 0.2,
					response_format: {
						type: 'json_schema',
						json_schema: companionSchema(candidates.map((c) => c.id))
					}
				}),
				signal: AbortSignal.timeout(30_000)
			}
		).catch(() => null);
		const ms = Date.now() - t0;
		const body = (await res?.json().catch(() => null)) as {
			result?: {
				response?: unknown;
				choices?: { message?: { content?: string } }[];
				usage?: { prompt_tokens: number; completion_tokens: number };
			};
		} | null;
		const u = body?.result?.usage;
		const cost = u
			? (u.prompt_tokens * PRICE[model][0] + u.completion_tokens * PRICE[model][1]) / 1e6
			: 0;
		spent += cost;
		let raw: unknown =
			body?.result?.response ?? body?.result?.choices?.[0]?.message?.content ?? null;
		if (typeof raw === 'string') {
			try {
				raw = JSON.parse(raw);
			} catch {
				raw = null;
			}
		}
		const errs =
			res?.status === 200
				? validate(raw, candidates, q, verified)
				: [`HTTP ${res?.status ?? 'none'}`];
		const a = raw as { reply?: string; picks?: { id: string }[] } | null;
		const rank = new Map(candidates.map((c, i) => [c.id, i]));
		const picks = (a?.picks ?? []).map((p) => p.id);
		rows.push({
			q,
			model,
			ok: errs.length === 0,
			errs,
			ms,
			neurons: Math.round(cost * 10) / 10,
			picks: picks.length,
			// How many picks come from the retrieval's own top six (its ranking is by relevance, then quality).
			topSix: picks.filter((id) => (rank.get(id) ?? 99) < 6).length,
			sentences: (a?.reply?.match(/[.!?](\s|$)/g) ?? []).length,
			reply: a?.reply ?? null
		});
		console.log(
			model.split('/').pop(),
			'|',
			q.slice(0, 40),
			'|',
			errs.length ? errs[0].slice(0, 70) : 'ok',
			'|',
			ms + 'ms',
			'|',
			Math.round(spent)
		);
	}
}
writeFileSync(outFile, JSON.stringify({ cap, spent: Math.round(spent), models, rows }, null, 1));
console.log('spent', Math.round(spent), 'neurons');
