// Shared by the enrich entry points: film ordering (canon + benchmark first) and the job_runs record. No env values are printed.
import { readFileSync } from 'node:fs';
import * as s from '../../src/lib/server/db/schema';
import type { Db } from '../../src/lib/server/db/types';

/** Highest-value films first: canon rows, then the benchmark identity set, then the rest in the given order. */
export async function priority(db: Db, ids: string[]): Promise<string[]> {
	const canon = new Set((await db.select({ id: s.canon.filmId }).from(s.canon)).map((c) => c.id));
	const bench = new Set(
		readFileSync('data/benchmark-qids.csv', 'utf8')
			.trim()
			.split(/\r?\n/)
			.slice(1)
			.map((r) => r.split(',')[2])
			.filter(Boolean)
	);
	const rank = (id: string) => (canon.has(id) ? 0 : bench.has(id) ? 1 : 2);
	return ids
		.map((id, i) => [id, i] as const)
		.sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1])
		.map(([id]) => id);
}

export async function recordRun(
	db: Db,
	job: string,
	status: 'succeeded' | 'failed',
	stats: unknown
) {
	await db.insert(s.jobRuns).values({ job, status, finishedAt: new Date(), stats: stats });
}
