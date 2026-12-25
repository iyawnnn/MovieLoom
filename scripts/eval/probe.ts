// Read-only probe of retrieval on the live dev catalog (no AI call): prints what a prompt retrieves.
import { connect } from '../ingest/lib';
import { retrieveCandidates } from '../../src/lib/server/ai/retrieve';

const db = connect();
const prompts = process.argv.slice(2);
for (const p of prompts) {
	const r = await retrieveCandidates(db, p, {});
	console.log(
		`\n> ${p}\n  match=${r.match.kind} n=${r.candidates.length} notes=${r.notes.map((n) => n.kind).join(',')}`
	);
	for (const c of r.candidates.slice(0, 12))
		console.log(`  - ${c.title} (${c.year}) :: ${c.genres.slice(0, 6).join(' | ')}`);
}
process.exit(0);
