// Turns two `ask.ts` outputs (system A "base", system B "new") into one blinded file for a judge, and the key.
// Judges see only each prompt and, per answer, the films (English display title, year, genres): no reply text, rating, reason or id.
// The X/Y assignment is a seeded shuffle. Usage:
//   node --env-file=.env node_modules/tsx/dist/cli.mjs scripts/eval/blind-pack.ts raw-base.md raw-new.md out-dir
import { readFileSync, writeFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';

const [baseFile, newFile, outDir] = process.argv.slice(2);
const sql = neon(process.env.DATABASE_URL!);

interface Turn {
	label: string;
	ids: string[];
}
interface Prompt {
	title: string;
	turns: Turn[];
}
function parse(file: string): Prompt[] {
	const out: Prompt[] = [];
	for (const block of readFileSync(file, 'utf8').split(/^## /m).slice(1)) {
		const [head, ...rest] = block.split('\n');
		const p: Prompt = { title: head.replace(/^\d+\.\s*/, ''), turns: [] };
		let cur: Turn | null = null;
		for (const line of rest) {
			if (line.startsWith('### turn')) p.turns.push((cur = { label: line.slice(4), ids: [] }));
			else if (line.startsWith('- ')) {
				if (!cur) p.turns.push((cur = { label: '', ids: [] }));
				const m = / id=(\S+)$/.exec(line);
				if (m) cur.ids.push(m[1]);
			}
		}
		if (!p.turns.length) p.turns.push({ label: '', ids: [] });
		out.push(p);
	}
	return out;
}
const base = parse(baseFile);
const nw = parse(newFile);
const all = [...new Set([...base, ...nw].flatMap((p) => p.turns.flatMap((t) => t.ids)))];
const rows = (await sql.query(
	`select id, coalesce(title_en, title_original) t, year, genres from films where id = any($1)`,
	[all]
)) as { id: string; t: string; year: number | null; genres: string[] }[];
const info = new Map(rows.map((r) => [r.id, r]));
const film = (id: string) => {
	const r = info.get(id);
	return r ? `${r.t} (${r.year ?? '?'}) [${r.genres.slice(0, 3).join(', ')}]` : id;
};
let seed = 20261227;
const rnd = () => (seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32;
const key: Record<string, { X: string; Y: string }> = {};
let md = '';
base.forEach((b, i) => {
	const n = nw[i];
	const flip = rnd() < 0.5;
	key[i + 1] = flip ? { X: 'new', Y: 'base' } : { X: 'base', Y: 'new' };
	md += `## ${i + 1}. ${b.title}\n\n`;
	for (const [side, sys] of [
		['X', flip ? n : b],
		['Y', flip ? b : n]
	] as const) {
		md += `### Answer ${side}\n\n`;
		for (const t of sys.turns)
			md += `${t.label ? t.label + '\n' : ''}${t.ids.length ? t.ids.map((id) => `- ${film(id)}`).join('\n') : '- (no films shown)'}\n\n`;
	}
});
writeFileSync(`${outDir}/blind-answers.md`, md);
writeFileSync(`${outDir}/blind-key.json`, JSON.stringify(key, null, '\t'));
console.log(`packed ${base.length} prompts`);
