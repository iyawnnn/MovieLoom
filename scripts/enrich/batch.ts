// Runs catalog import jobs as one batch and writes its import report (CSV and Markdown) to reports/catalog/<start>.
// Needs DATABASE_URL, and whatever the named jobs need, in the environment.
//   pnpm catalog:batch "enrich:discover --max-new 200" "enrich:shows --max-new 50" ingest:franchises
//       --minutes 40    ends the running job then, and starts no other
//       --db-mb 150     starts no job once this much was read from the database
// Each job is a package.json job with its options, split on spaces. A job that exits with an error stops the rest. The report is
// written either way, and kept in job_runs: `pnpm ops import-report` downloads the latest. One batch at a time per database.
import { spawn } from 'node:child_process';
import {
	closeSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	openSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { and, eq, ne, sql } from 'drizzle-orm';
import {
	buildReport,
	databaseBytes,
	snapshot,
	type Meter
} from '../../src/lib/server/enrich/batch-report';
import * as s from '../../src/lib/server/db/schema';
import { arg, connect } from '../ingest/lib';

/** Neon's free plan gives 1 GB, which every branch's own changes share. */
const MAX_BYTES = 700 * 1024 * 1024;
/** A batch marked running for longer than this was killed. */
const ABANDONED_MS = 2 * 3_600_000;

// On GitHub the log is public, and jobs print titles, ids and queries. There it gets counts only: what the jobs print is kept
// with the report, and an error is cut to its cause (a database error's own message repeats the query and its values).
const quiet = !!process.env.CI;
if (quiet)
	process.on('uncaughtException', (e) => {
		const cause = e.cause instanceof Error ? e.cause.message : e.message;
		console.error(`${e.name}: ${cause.split('\n')[0]}`);
		process.exitCode = 1;
	});

const { scripts } = JSON.parse(readFileSync('package.json', 'utf8')) as {
	scripts: Record<string, string>;
};
const limit = (name: string, def: number, max: number) => {
	const n = Number(arg(name, String(def)));
	if (!(n > 0 && n <= max)) throw new Error(`--${name} needs a number up to ${max}`);
	return n;
};
const minutes = limit('minutes', 40, 110);
const dbMb = limit('db-mb', 150, 1000);
const specs = process.argv
	.slice(2)
	.filter((a, i, all) => ![a, all[i - 1]].some((x) => x === '--minutes' || x === '--db-mb'));
// Every job is checked before the first one runs.
const jobs = specs.map((spec) => {
	const [name, ...args] = spec.trim().split(/\s+/);
	const file = /^(enrich|ingest|maintain):/.test(name)
		? scripts[name]?.split(' ').at(-1)
		: undefined;
	if (!file?.endsWith('.ts')) throw new Error(`not an import job: ${name}`);
	return { spec, file, args };
});
if (!jobs.length) throw new Error('name at least one job, e.g. pnpm catalog:batch enrich:discover');

const db = connect();
const start = new Date();
const deadline = start.getTime() + minutes * 60_000;
const since = start.toISOString().slice(0, 10);
const notes: string[] = [];

const running = and(eq(s.jobRuns.job, 'catalog:batch'), eq(s.jobRuns.status, 'running'));
const open = await db.select({ at: s.jobRuns.startedAt }).from(s.jobRuns).where(running);
// shortcut: read, then insert, so two batches started in the same second both run. The workflow's concurrency group covers that.
for (const { at } of open) {
	if (start.getTime() - at.getTime() < ABANDONED_MS)
		throw new Error(
			`another batch has been running since ${at.toISOString()}. If it was killed, this works two hours after its start`
		);
	notes.push(
		`The batch of ${at.toISOString()} was cut off and left no report: what it added is not listed as new here.`
	);
}
if (open.length)
	await db.update(s.jobRuns).set({ status: 'failed', finishedAt: start }).where(running);

const before = await snapshot(db, since);
if (before.bytes > MAX_BYTES)
	throw new Error(`the database already holds ${Math.round(before.bytes / 1024 / 1024)} MB`);
const [run] = await db
	.insert(s.jobRuns)
	.values({ job: 'catalog:batch', status: 'running' })
	.returning({ id: s.jobRuns.id });
const finish = (status: 'succeeded' | 'failed', stats?: unknown) =>
	db
		.update(s.jobRuns)
		.set({ status, finishedAt: new Date(), stats })
		.where(eq(s.jobRuns.id, run.id));

const dir = join('reports', 'catalog', start.toISOString().slice(0, 19).replaceAll(':', '-'));
const tmp = mkdtempSync(join(tmpdir(), 'batch-'));
const logFile = join(tmp, 'log.txt');
const log = quiet ? openSync(logFile, 'a') : 'inherit';
const meter = pathToFileURL(resolve('scripts/enrich/meter.mjs')).href;

// Ctrl+C or a cancelled workflow ends the running job; this process stays to report what was already written.
let interrupted = false;
let stopJob = () => {};
for (const signal of ['SIGINT', 'SIGTERM'] as const)
	process.on(signal, () => {
		interrupted = true;
		stopJob();
	});

/** Not spawnSync: that would leave this process deaf to signals, and to its database connection closing during a long job. */
const runJob = (args: string[], out: string) =>
	new Promise<{ code: number; timedOut: boolean }>((ok) => {
		const child = spawn(process.execPath, args, {
			stdio: ['ignore', log, log],
			env: { ...process.env, BATCH_METER: out }
		});
		stopJob = () => child.kill();
		let timedOut = false;
		const timer = setTimeout(() => {
			timedOut = true;
			child.kill();
		}, deadline - Date.now());
		const end = (code: number) => {
			clearTimeout(timer);
			ok({ code, timedOut });
		};
		child.on('error', () => end(1));
		child.on('exit', (code) => end(code ?? 1));
	});

const done: { spec: string; code: number }[] = [];
const meters: Meter[] = [];
for (const [i, job] of jobs.entries()) {
	const read = databaseBytes(meters) / 1024 / 1024;
	const why =
		Date.now() >= deadline
			? `the ${minutes} minutes were used up`
			: read >= dbMb
				? `${Math.round(read)} MB had been read from the database, past the limit of ${dbMb}`
				: '';
	if (why) {
		notes.push(
			`Not run, because ${why}: ${jobs
				.slice(i)
				.map((j) => `\`${j.spec}\``)
				.join(', ')}.`
		);
		break;
	}
	const out = join(tmp, `${i}.json`);
	const r = await runJob(['--import', 'tsx', '--import', meter, job.file, ...job.args], out);
	done.push({ spec: job.spec, code: r.code });
	if (existsSync(out)) meters.push(JSON.parse(readFileSync(out, 'utf8')) as Meter);
	if (interrupted) notes.push(`Stopped by hand during \`${job.spec}\`.`);
	else if (r.timedOut)
		notes.push(`\`${job.spec}\` was ended after ${minutes} minutes. The next run continues it.`);
	if (r.code || interrupted) break;
}
if (quiet) closeSync(log as number);
const output = quiet ? readFileSync(logFile, 'utf8').slice(-20_000) : undefined;
rmSync(tmp, { recursive: true, force: true });

// A bulk import leaves the search indexes with a long unsorted list, and Postgres then reads whole tables instead: looking a name up
// took 138 ms, 2 ms after this. A failure costs speed only.
await db
	.execute(sql`vacuum (analyze) people, films`)
	.catch(() => notes.push('The search indexes were not tidied after the import (vacuum failed).'));

try {
	const after = await snapshot(db, since);
	const runs = await db
		.select({ job: s.jobRuns.job, status: s.jobRuns.status, stats: s.jobRuns.stats })
		.from(s.jobRuns)
		.where(
			and(
				ne(s.jobRuns.job, 'catalog:batch'),
				sql`(${s.jobRuns.startedAt} >= ${before.at}::timestamptz or ${s.jobRuns.finishedAt} >= ${before.at}::timestamptz)`
			)
		)
		.orderBy(s.jobRuns.id);
	const ok =
		done.length === jobs.length &&
		done.every((j) => !j.code) &&
		runs.every((r) => r.status !== 'failed');
	const report = buildReport(before, after, { jobs: done, runs, meters, notes });
	mkdirSync(dir, { recursive: true });
	// The byte order mark makes Excel read the file as UTF-8.
	writeFileSync(join(dir, 'report.csv'), `\ufeff${report.csv}`);
	writeFileSync(join(dir, 'summary.md'), report.markdown);
	await finish(ok ? 'succeeded' : 'failed', { ...report, output });
	console.log(`report: ${dir}, run ${run.id}, ${JSON.stringify(report.counts)}`);
	for (const n of notes) console.log(n);
	if (!ok) process.exitCode = 1;
} catch (e) {
	await finish('failed').catch(() => undefined);
	throw e;
}
