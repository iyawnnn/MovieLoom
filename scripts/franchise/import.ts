// Validates and loads data/franchise/*.json. `--dry` validates and reports matches without writing.
//   pnpm ingest:franchises [--dry]
import { readdirSync, readFileSync } from 'node:fs';
import {
	loadFranchise,
	loadLinks,
	validateFranchise,
	type FranchiseFile
} from '../../src/lib/server/franchise/import';
import { connect } from '../ingest/lib';

const dry = process.argv.includes('--dry');
const db = connect();
const dir = 'data/franchise';
const loaded: FranchiseFile[] = [];
for (const name of readdirSync(dir)
	.filter((n) => n.endsWith('.json'))
	.sort()) {
	const { file, problems } = validateFranchise(JSON.parse(readFileSync(`${dir}/${name}`, 'utf8')));
	for (const p of problems) console.log('  problem:', p);
	if (!file) {
		console.log(`${name}: rejected`);
		continue;
	}
	if (dry) {
		console.log(`${file.slug}: ${file.entries.length} entries OK, ${problems.length} problems`);
		continue;
	}
	const r = await loadFranchise(db, file);
	loaded.push(file);
	console.log(
		`${r.slug}: ${r.entries} entries, ${r.matchedFilms} matched to catalog films, ${r.unmatchedFilms.length} film entries not in catalog; ${r.matchedShows} show entries matched, ${r.unmatchedShows.length} not in catalog`
	);
	const missing = [...r.unmatchedFilms, ...r.unmatchedShows];
	if (missing.length) console.log('   not in catalog:', missing.slice(0, 40).join('; '));
}
for (const f of loaded) await loadLinks(db, f.slug, f.links);
process.exit(0);
