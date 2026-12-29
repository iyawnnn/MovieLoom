// Runs catalog import jobs as one batch and writes its import report (CSV and Markdown) to reports/catalog/<start>.
// Needs DATABASE_URL, and whatever the named jobs need, in .env.
//   pnpm catalog:batch "enrich:discover --max-new 200" "enrich:shows --max-new 50" ingest:franchises
// Each argument is a package.json job with its options, split on spaces. A job that fails stops the rest; the report is
// still written. shortcut: the "before" snapshot is held in memory, so killing this process itself leaves no report.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { sql } from 'drizzle-orm';
import { buildReport, snapshot, type Meter } from '../../src/lib/server/enrich/batch-report';
import * as s from '../../src/lib/server/db/schema';
import { connect } from '../ingest/lib';

const { scripts } = JSON.parse(readFileSync('package.json', 'utf8')) as {
	scripts: Record<string, string>;
};
// Every job is checked before the first one runs.
const jobs = process.argv.slice(2).map((spec) => {
	const [name, ...args] = spec.trim().split(/\s+/);
	const file = /^(enrich|ingest):/.test(name) ? scripts[name]?.split(' ').at(-1) : undefined;
	if (!file?.endsWith('.ts')) throw new Error(`not an import job: ${name}`);
	return { spec, file, args };
});
if (!jobs.length) throw new Error('name at least one job, e.g. pnpm catalog:batch enrich:discover');

const db = connect();
const since = new Date().toISOString().slice(0, 10);
const before = await snapshot(db, since);
const dir = join('reports', 'catalog', new Date().toISOString().slice(0, 19).replaceAll(':', '-'));
const tmp = mkdtempSync(join(tmpdir(), 'batch-'));
const meter = pathToFileURL(resolve('scripts/enrich/meter.mjs')).href;

// Ctrl+C stops the running job; this process stays to report what was already written.
let interrupted = false;
process.on('SIGINT', () => (interrupted = true));

const done: { spec: string; code: number }[] = [];
const meters: Meter[] = [];
for (const [i, job] of jobs.entries()) {
	const out = join(tmp, `${i}.json`);
	const r = spawnSync(
		process.execPath,
		['--import', 'tsx', '--import', meter, job.file, ...job.args],
		{ stdio: 'inherit', env: { ...process.env, BATCH_METER: out } }
	);
	done.push({ spec: job.spec, code: r.status ?? 1 });
	if (existsSync(out)) meters.push(JSON.parse(readFileSync(out, 'utf8')) as Meter);
	// Lets a Ctrl+C that arrived during the job be delivered.
	await new Promise((ok) => setImmediate(ok));
	if (r.status !== 0 || interrupted) break;
}
rmSync(tmp, { recursive: true, force: true });

const after = await snapshot(db, since);
const runs = await db
	.select({ job: s.jobRuns.job, status: s.jobRuns.status, stats: s.jobRuns.stats })
	.from(s.jobRuns)
	.where(
		sql`${s.jobRuns.startedAt} >= ${before.at}::timestamptz or ${s.jobRuns.finishedAt} >= ${before.at}::timestamptz`
	)
	.orderBy(s.jobRuns.id);
const report = buildReport(before, after, { jobs: done, runs, meters });
mkdirSync(dir, { recursive: true });
// The byte order mark makes Excel read the file as UTF-8.
writeFileSync(join(dir, 'report.csv'), `\ufeff${report.csv}`);
writeFileSync(join(dir, 'summary.md'), report.markdown);
console.log(`report: ${dir}`);
if (interrupted || done.length < jobs.length || done.some((j) => j.code)) process.exitCode = 1;
