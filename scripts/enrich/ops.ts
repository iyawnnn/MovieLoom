// Operator tool. No secrets are printed.
//   pnpm ops report            today's free-tier counters against the app's budgets
//   pnpm ops stop art|ai       emergency stop until 00:00 UTC, no redeploy (cached images keep being served)
//   pnpm ops resume art|ai     lift it
//   pnpm ops import-report [run]  downloads the report of a catalog batch (default: the latest) to reports/catalog/run-<id>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { and, desc, eq, isNotNull } from 'drizzle-orm';
import { jobRuns } from '../../src/lib/server/db/schema';
import { setStop, usageReport } from '../../src/lib/server/usage-report';
import { connect } from '../ingest/lib';

const [cmd, what] = process.argv.slice(2);
const db = connect();
const now = new Date();
if (cmd === 'report') {
	for (const l of await usageReport(db, now))
		console.log(
			`${l.name.padEnd(36)} ${String(l.used).padStart(8)} / ${String(l.limit).padEnd(6)} ${String(l.pct).padStart(6)}%  ${l.note ?? ''}`
		);
} else if ((cmd === 'stop' || cmd === 'resume') && (what === 'art' || what === 'ai')) {
	await setStop(db, what, cmd === 'stop', now);
	console.log(`${what}: ${cmd === 'stop' ? 'stopped until 00:00 UTC' : 'resumed'}`);
} else if (cmd === 'import-report' && (what === undefined || /^\d+$/.test(what))) {
	const [run] = await db
		.select()
		.from(jobRuns)
		.where(
			and(
				eq(jobRuns.job, 'catalog:batch'),
				isNotNull(jobRuns.stats),
				what ? eq(jobRuns.id, Number(what)) : undefined
			)
		)
		.orderBy(desc(jobRuns.id))
		.limit(1);
	if (!run) throw new Error('no such batch report');
	const { csv, markdown, output } = run.stats as { csv: string; markdown: string; output?: string };
	const dir = join('reports', 'catalog', `run-${run.id}`);
	mkdirSync(dir, { recursive: true });
	writeFileSync(join(dir, 'report.csv'), `\ufeff${csv}`);
	writeFileSync(join(dir, 'summary.md'), markdown);
	if (output) writeFileSync(join(dir, 'output.txt'), output);
	console.log(`${dir} (${run.status}, ${run.startedAt.toISOString()})`);
} else {
	console.error(
		'usage: ops report | ops stop art|ai | ops resume art|ai | ops import-report [run]'
	);
	process.exitCode = 1;
}
