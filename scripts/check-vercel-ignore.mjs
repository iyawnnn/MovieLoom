// Asserts the guard in vercel.json: movieloom-legacy (v1, kept for rollback) is connected to this repo and must SKIP every
// build, or it would replace the v1 deployment. Any other project builds. Missing project id fails safe (skip).
// Vercel contract: ignoreCommand exit 0 = skip the build, exit 1 = build.
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const OLD = 'prj_7lR9AQZ7OiHNgCqZVDGbZHMTs1if';
const { ignoreCommand } = JSON.parse(
	readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')
);
if (!ignoreCommand?.includes(OLD))
	throw new Error('vercel.json ignoreCommand does not reference the old project id');

const run = (id) => {
	const env = { ...process.env };
	delete env.VERCEL_PROJECT_ID;
	if (id !== undefined) env.VERCEL_PROJECT_ID = id;
	return spawnSync('sh', ['-c', ignoreCommand], { env }).status;
};
const cases = [
	['old project skips', OLD, 0],
	['unset id skips (fail safe)', undefined, 0],
	['empty id skips (fail safe)', '', 0],
	['any other project builds', 'prj_example', 1]
];
let bad = 0;
for (const [name, id, want] of cases) {
	const got = run(id);
	if (got !== want) bad++;
	console.log(`${got === want ? 'PASS' : 'FAIL'}  ${name} (exit ${got}, want ${want})`);
}
process.exitCode = bad ? 1 : 0;
