// Packs an e2e result into a plain-text review sheet: one block per turn, with the conversation so far.
import { readFileSync, writeFileSync } from 'node:fs';
const [inp, out] = process.argv.slice(2);
const d = JSON.parse(readFileSync(inp, 'utf8'));
let text = '';
for (const r of d.results) {
	const said = [];
	r.turns.forEach((t, i) => {
		text += `=== ${r.id}.${i + 1} [${r.category}]\n`;
		if (said.length) text += `Conversation so far: ${said.map((s) => `"${s}"`).join(' -> ')}\n`;
		text += `USER SAYS NOW: "${t.message}"\nMODE: ${t.mode}${t.why ? ' (' + t.why + ')' : ''}\nASSISTANT REPLY: ${t.reply}\n`;
		(t.picks ?? []).forEach((p, j) => {
			text += `  ${j + 1}. ${p.title} (${p.year ?? '?'}) genres=[${(p.genres ?? []).slice(0, 4).join(', ')}]\n     article: ${(p.lead ?? '').replace(/\s+/g, ' ').slice(0, 260)}\n`;
		});
		if (!(t.picks ?? []).length) text += '  (no films shown)\n';
		said.push(t.message);
	});
}
writeFileSync(out, text);
console.log('chars', text.length);
