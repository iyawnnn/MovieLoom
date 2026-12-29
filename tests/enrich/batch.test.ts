// The batch runner itself, as the scheduled workflow starts it: a process of its own, reaching the database over HTTP with the
// jobs' own role (scripts/enrich/job-role.sql).
import { execFile } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeEach, expect, it } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import * as s from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { neonHttp } from '../helpers/neon-http';

const { db, client, close } = await testDb();
await client.exec(readFileSync('scripts/enrich/job-role.sql', 'utf8'));
await client.exec('set role catalog_jobs');
const neon = await neonHttp(client);
const made: string[] = [];
const ci = process.env.CI;
afterAll(async () => {
	for (const d of made) rmSync(d, { recursive: true, force: true });
	await neon.close();
	await close();
});
beforeEach(async () => {
	await db.delete(s.jobRuns);
	await db.delete(s.usage);
});

const script = (file: string, ...args: string[]) =>
	new Promise<{ code: number; out: string }>((ok) =>
		execFile(
			process.execPath,
			['--import', 'tsx', `scripts/enrich/${file}`, ...args],
			{ env: { ...process.env, ...neon.env } },
			(e, stdout, stderr) => {
				const dir = /reports[\\/]catalog[\\/][\w-]+/.exec(stdout)?.[0];
				if (dir) made.push(dir);
				ok({ code: e ? Number(e.code) || 1 : 0, out: stdout + stderr });
			}
		)
	);
const batches = () =>
	db.select().from(s.jobRuns).where(eq(s.jobRuns.job, 'catalog:batch')).orderBy(asc(s.jobRuns.id));

it('runs the jobs, keeps the report in the database, and gives it back', async () => {
	await db.insert(s.usage).values({ scope: 'ip:x', day: '2020-01-01' });
	const r = await script('batch.ts', 'maintain:prune');
	expect(r.out).toContain('"added":0');
	expect(r.code).toBe(0);
	expect(await db.select().from(s.usage)).toEqual([]);
	const [run] = await batches();
	expect(run).toMatchObject({ status: 'succeeded', stats: { counts: { failed: 0 } } });
	const back = await script('ops.ts', 'import-report');
	expect(back.code).toBe(0);
	expect(readFileSync(join(made.at(-1)!, 'summary.md'), 'utf8')).toBe(
		(run.stats as { markdown: string }).markdown
	);
}, 60_000);

it('ends a job at the time limit, runs no other, and still reports', async () => {
	const r = await script(
		'batch.ts',
		'--minutes',
		'0.0001',
		'maintain:prune',
		'ingest:franchises --dry'
	);
	expect(r.code).toBe(1);
	const [run] = await batches();
	expect(run.status).toBe('failed');
	expect((run.stats as { markdown: string }).markdown).toMatch(
		/Not run, because the 0.0001 minutes/
	);
}, 60_000);

it('refuses to run beside another batch, and says when an earlier one was cut off', async () => {
	await db.insert(s.jobRuns).values({ job: 'catalog:batch', status: 'running' });
	const beside = await script('batch.ts', 'maintain:prune');
	expect(beside.code).toBe(1);
	expect(beside.out).toContain('another batch has been running');
	await db.update(s.jobRuns).set({ startedAt: new Date(Date.now() - 3 * 3_600_000) });
	expect((await script('batch.ts', 'maintain:prune')).code).toBe(0);
	const [old, run] = await batches();
	expect(old.status).toBe('failed');
	expect((run.stats as { markdown: string }).markdown).toContain('was cut off and left no report');
}, 60_000);

it('rejects a name that is not an import job before it touches anything', async () => {
	for (const bad of ['db:migrate', 'enrich:nothing', '--minute'])
		expect((await script('batch.ts', 'maintain:prune', bad)).code).toBe(1);
	expect(await batches()).toEqual([]);
}, 60_000);

it('the role reaches every catalog table and none that is about a viewer', async () => {
	const { rows } = await client.query<{ name: string; open: boolean }>(
		`select relname as name, has_table_privilege('catalog_jobs', oid, 'select, insert, update, delete') as open
		from pg_class where relkind = 'r' and relnamespace = 'public'::regnamespace order by relname`
	);
	// A new table fails here until someone decides which side it is on.
	expect(rows.filter((r) => !r.open).map((r) => r.name)).toEqual([
		'account',
		'conversation_messages',
		'conversations',
		'library',
		'rate_limit',
		'session',
		'user',
		'user_interest',
		'user_signal',
		'user_taste',
		'verification',
		'watch_events'
	]);
	// Nor through the catalog: deleting a film would delete it from every library.
	for (const q of ['select 1 from session', 'delete from films'])
		await expect(client.query(q)).rejects.toThrow('permission denied');
});

it('prints counts only where the log is public, and keeps the output with the report', async () => {
	process.env.CI = 'true';
	try {
		await db.insert(s.films).values({ id: 'Q1', titleOriginal: 'Harbor Run', tier: 'A' });
		const r = await script('batch.ts', 'enrich:tiers --lead');
		expect(r).toMatchObject({ code: 0 });
		expect(r.out).toContain('"updated":1');
		expect(r.out).not.toMatch(/Q1|Harbor/);
		const [run] = await batches();
		expect(run.stats).toMatchObject({ output: expect.stringContaining('Q1') as string });
		// A database error names its cause, not the query or its values.
		await client.exec(
			'reset role; revoke insert on job_runs from catalog_jobs; set role catalog_jobs'
		);
		const refused = await script('batch.ts', 'maintain:prune');
		expect(refused.code).toBe(1);
		expect(refused.out.trim()).toMatch(/^\w+: permission denied for table job_runs$/);
	} finally {
		await client.exec(
			'reset role; grant insert on job_runs to catalog_jobs; set role catalog_jobs'
		);
		if (ci === undefined) delete process.env.CI;
		else process.env.CI = ci;
	}
}, 60_000);
