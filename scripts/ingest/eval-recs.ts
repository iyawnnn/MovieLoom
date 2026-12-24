// Live evaluation of the companion on realistic requests: the real catalog, the real Wikidata lookup, optionally the real
// Workers AI model. The requests are test INPUTS only; nothing here recommends a film. Read the output as a viewer would.
//
// Usage: node --env-file=.env node_modules/tsx/dist/cli.mjs scripts/ingest/eval-recs.ts [--no-ai] [--mature] [--lookup] [--q "text"]...
//   --no-ai    catalog answer only (no Workers AI call)
//   --mature   behave like a viewer who turned on "Show mature films"
//   --lookup   allow on-demand Wikidata imports (writes the imported films to the database in .env)
// Never prints credentials.
import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import * as schema from '../../src/lib/server/db/schema.ts';
import { createDbUsageStore } from '../../src/lib/server/ai/store.ts';
import { DEFAULT_LIMITS } from '../../src/lib/server/ai/budget.ts';
import { createResolver } from '../../src/lib/server/ingest/ondemand.ts';
import { handleCompanion } from '../../src/routes/api/companion/handle.ts';

const { DATABASE_URL, CF_ACCOUNT_ID, CF_API_TOKEN, UA_CONTACT } = process.env;
if (!DATABASE_URL) throw new Error('DATABASE_URL is not set');
const flag = (n: string) => process.argv.includes(`--${n}`);
const queries = process.argv.flatMap((a, i) => (a === '--q' ? [process.argv[i + 1]] : []));

const CASES = queries.length
	? queries
	: [
			'I want movies like Shutter Island, what do you recommend?',
			'Gusto ko ng pelikulang parang Interstellar',
			'recommend me a romantic comedy',
			'psychological thriller na may twist',
			'something scary tonight, horror please',
			'Marvel MCU movies',
			'magandang pelikulang Pilipino na nakakaiyak',
			'gusto ko ng nakakatawang Pinoy na movie',
			'moveis simlar to inceptoin',
			'ano ang magandang horor na pinoy?'
		];

const db = drizzle(neon(DATABASE_URL), { schema });
const store = createDbUsageStore(db);
const useAi = !flag('no-ai') && !!CF_ACCOUNT_ID && !!CF_API_TOKEN;
const net = {
	fetch: globalThis.fetch,
	userAgent: `MovieLoom/2.0 (${UA_CONTACT ?? 'https://github.com/iyawnnn/MovieLoom'}) eval`,
	sleep: (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
	now: () => Date.now()
};
const lookup = flag('lookup')
	? createResolver({ db, store, net, now: () => new Date() })
	: undefined;

for (const message of CASES) {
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
			lookup
		},
		{ body: { message }, ip: '127.0.0.1', includeMature: flag('mature') }
	);
	console.log(`\n> ${message}`);
	console.log(
		`  [${r.mode}${r.why ? '/' + r.why : ''}] ${Date.now() - t0} ms, ${r.picks.length} picks`
	);
	console.log(`  ${r.reply}`);
	for (const p of r.picks)
		console.log(
			`   - ${p.film.titleEn ?? p.film.title} (${p.film.year ?? '?'}) [${p.film.genres.slice(0, 3).join(', ')}]${p.reason ? ' :: ' + p.reason : ''}${p.film.mature ? ' (mature)' : ''}`
		);
}
