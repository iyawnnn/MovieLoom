// Prints the companion's answer to each query in a JSON array file, as markdown for a blind reviewer. An entry is one
// message or an array of messages (a conversation: each turn carries history, shown films and intent like the page does).
// Catalog only by default (no AI turn spent). EVAL_AI=1 adds the model (spends neurons, capped at EVAL_NEURONS, default 3000).
// TMDB_ENABLED=true reads TMDB data exactly as the app does with the switch on.
//   node --env-file=.env node_modules/tsx/dist/cli.mjs scripts/eval/ask.ts queries.json out.md
import { readFileSync, writeFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import * as schema from '../../src/lib/server/db/schema.ts';
import { createDbUsageStore } from '../../src/lib/server/ai/store.ts';
import { DEFAULT_LIMITS } from '../../src/lib/server/ai/budget.ts';
import { createQueryEmbedder } from '../../src/lib/server/ai/query-embedder.ts';
import { handleCompanion } from '../../src/routes/api/companion/handle.ts';
import { configureProviders } from '../../src/lib/server/providers.ts';

const { DATABASE_URL, CF_ACCOUNT_ID, CF_API_TOKEN } = process.env;
if (!DATABASE_URL) throw new Error('DATABASE_URL is not set');
const [qFile, outFile] = process.argv.slice(2);
const queries = JSON.parse(readFileSync(qFile, 'utf8')) as (string | string[])[];
const ai = process.env.EVAL_AI === '1';
configureProviders({ tmdb: process.env.TMDB_ENABLED === 'true' });
const db = drizzle(neon(DATABASE_URL), { schema });
const store = createDbUsageStore(db);
const semantic = createQueryEmbedder({
	accountId: CF_ACCOUNT_ID,
	token: CF_API_TOKEN,
	fetch: globalThis.fetch,
	store,
	limits: DEFAULT_LIMITS,
	whoScope: 'user:bench'
});
const limits = {
	...DEFAULT_LIMITS,
	enabled: ai,
	dailyNeuronBudget: Number(process.env.EVAL_NEURONS ?? 3000),
	userTurnsPerDay: 1000,
	ipTurnsPerDay: 1000
};
let md = '';
for (const [i, q] of queries.entries()) {
	const turns = Array.isArray(q) ? q : [q];
	const history: { role: 'user' | 'assistant'; content: string }[] = [];
	let shown: string[] = [];
	let intent: Record<string, unknown> | undefined;
	md += `## ${i + 1}. ${turns.join('  →  ')}\n\n`;
	for (const [t, message] of turns.entries()) {
		const r = await handleCompanion(
			{
				db,
				store,
				limits,
				ipSecret: 'eval',
				fetch: globalThis.fetch,
				semantic,
				accountId: CF_ACCOUNT_ID,
				token: CF_API_TOKEN
			},
			{
				body: {
					message,
					history,
					...(shown.length ? { shown } : {}),
					...(intent ? { intent } : {})
				},
				ip: '127.0.0.1'
			}
		);
		history.push({ role: 'user', content: message }, { role: 'assistant', content: r.reply });
		shown = [...shown, ...r.picks.map((p) => p.film.id)];
		intent = r.intent;
		if (turns.length > 1) md += `### turn ${t + 1}: ${message}\n\n`;
		md += `Mode: ${r.mode}${r.why ? ` (${r.why})` : ''}. Reply: ${r.reply}\n\n`;
		md += r.picks.length
			? r.picks
					.map(
						(p) =>
							`- ${p.film.title}${p.film.titleOriginal ? ` / ${p.film.titleOriginal}` : ''} (${p.film.year ?? '?'}) [${p.film.genres.slice(0, 3).join(', ')}]${p.film.certification ? ` ${p.film.certification}` : ''}${p.film.rating ? ` | ${p.film.rating.score.toFixed(1)}/10 ${p.film.rating.source}, ${p.film.rating.votes} votes` : ''}${p.reason ? ` | why: ${p.reason}` : ''} id=${p.film.id}`
					)
					.join('\n')
			: '- (no films shown)';
		md += '\n\n';
	}
}
writeFileSync(outFile, md);
console.log(
	`wrote ${queries.length} answers to ${outFile} (tmdb=${process.env.TMDB_ENABLED === 'true'}, ai=${ai})`
);
