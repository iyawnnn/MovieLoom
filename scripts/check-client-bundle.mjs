// After `pnpm build`: the browser bundle must not contain the name of any server secret.
// Names are read from .env.example so a new secret is covered automatically.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const secretNames = readFileSync(new URL('../.env.example', import.meta.url), 'utf8')
	.split(/\r?\n/)
	.map((l) => l.match(/^([A-Z][A-Z0-9_]+)=/)?.[1])
	.filter((n) => n && n !== 'UA_CONTACT' && n !== 'ORIGIN' && !/^(AI_|YT_)/.test(n));

const root = '.svelte-kit/output/client';
const walk = (dir) =>
	readdirSync(dir).flatMap((n) =>
		statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]
	);

let scanned = 0;
const leaks = [];
for (const file of walk(root).filter((f) => /\.(js|css|html|json|mjs)$/.test(f))) {
	scanned++;
	// Better Auth's browser client ships a table of env var NAMES (getters that read nothing in a browser).
	// Strip that table so only a real use of a name is flagged; no value can be in it.
	const text = readFileSync(file, 'utf8').replace(
		/Object\.freeze\(\{get BETTER_AUTH_SECRET\(\)\{[^}]*?\}[\s\S]*?\}\)/,
		''
	);
	for (const name of secretNames) if (text.includes(name)) leaks.push(`${file}: ${name}`);
}
if (scanned === 0) throw new Error(`no client files found under ${root}: run pnpm build first`);
console.log(`scanned ${scanned} client files for ${secretNames.length} secret names`);
if (leaks.length) {
	console.error(`FAIL\n${leaks.join('\n')}`);
	process.exitCode = 1;
} else console.log('PASS  no secret names in the client bundle');
