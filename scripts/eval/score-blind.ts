// Scores two blind judges' G/O/B/V/U letters against the key: GOOD+OK share, violation share, and better-answer wins per system.
//   node scripts/eval/score-blind.ts <blind-key.json> <judge.json> [judge.json ...]
import { readFileSync } from 'node:fs';
const [keyFile, ...judges] = process.argv.slice(2);
const key = JSON.parse(readFileSync(keyFile, 'utf8')) as Record<string, { X: string; Y: string }>;
for (const file of judges) {
	const j = JSON.parse(readFileSync(file, 'utf8')) as {
		prompts: { p: number; X: string; Y: string; better: string }[];
	};
	const t: Record<
		'base' | 'new',
		{ n: number; go: number; v: number; g: number; win: number; empty: number }
	> = {
		base: { n: 0, go: 0, v: 0, g: 0, win: 0, empty: 0 },
		new: { n: 0, go: 0, v: 0, g: 0, win: 0, empty: 0 }
	};
	let ties = 0;
	for (const r of j.prompts) {
		for (const side of ['X', 'Y'] as const) {
			const sys = key[r.p][side] as 'base' | 'new';
			const s = r[side].replace(/U/g, '');
			if (!r[side].length) t[sys].empty++;
			t[sys].n += s.length;
			t[sys].go += [...s].filter((c) => c === 'G' || c === 'O').length;
			t[sys].g += [...s].filter((c) => c === 'G').length;
			t[sys].v += [...s].filter((c) => c === 'V').length;
		}
		if (r.better === 'tie') ties++;
		else t[key[r.p][r.better as 'X' | 'Y'] as 'base' | 'new'].win++;
	}
	console.log(file.split(/[\\/]/).pop());
	for (const s of ['base', 'new'] as const) {
		const x = t[s];
		console.log(
			`  ${s.padEnd(4)} films ${x.n}  GOOD+OK ${((100 * x.go) / x.n).toFixed(1)}%  GOOD ${((100 * x.g) / x.n).toFixed(1)}%  violations ${((100 * x.v) / x.n).toFixed(1)}%  empty answers ${x.empty}  better-answer wins ${x.win}`
		);
	}
	console.log(`  ties ${ties}`);
}
