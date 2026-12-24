// Prints the companion's answer to each query in a JSON array file (catalog only, no AI turn spent), as markdown for a
// blind reviewer. Usage: node --env-file=.env node_modules/tsx/dist/cli.mjs scripts/eval/ask.ts queries.json out.md
import { readFileSync, writeFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import * as schema from '../../src/lib/server/db/schema.ts';
import { createDbUsageStore } from '../../src/lib/server/ai/store.ts';
import { DEFAULT_LIMITS } from '../../src/lib/server/ai/budget.ts';
import { createQueryEmbedder } from '../../src/lib/server/ai/query-embedder.ts';
import { handleCompanion } from '../../src/routes/api/companion/handle.ts';

const { DATABASE_URL, CF_ACCOUNT_ID, CF_API_TOKEN } = process.env;
if (!DATABASE_URL) throw new Error('DATABASE_URL is not set');
const [qFile, outFile] = process.argv.slice(2);
const queries = JSON.parse(readFileSync(qFile, 'utf8')) as string[];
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
let md = '';
for (const [i, q] of queries.entries()) {
	const r = await handleCompanion(
		{
			db,
			store,
			limits: { ...DEFAULT_LIMITS, enabled: false },
			ipSecret: 'eval',
			fetch: globalThis.fetch,
			semantic
		},
		{ body: { message: q, history: [] }, ip: '127.0.0.1', includeMature: false }
	);
	md += `## ${i + 1}. ${q}\n\nReply: ${r.reply}\n\n`;
	md += r.picks.length
		? r.picks
				.map(
					(p) =>
						`- ${p.film.title}${p.film.titleEn && p.film.titleEn !== p.film.title ? ` / ${p.film.titleEn}` : ''} (${p.film.year ?? '?'}) [${p.film.genres.slice(0, 3).join(', ')}]`
				)
				.join('\n')
		: '- (no films shown)';
	md += '\n\n';
}
writeFileSync(outFile, md);
console.log(`wrote ${queries.length} answers to ${outFile}`);
