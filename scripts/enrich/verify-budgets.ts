// Concurrency check of the app-level budgets against the REAL Neon dev database (many serverless instances = many
// callers sharing one database). No provider is contacted: fetch and lookup are fakes. Rows are written under the
// day 2099-01-01 and removed afterwards, so real counters are untouched.
//   pnpm exec node --env-file=.env node_modules/tsx/dist/cli.mjs scripts/enrich/verify-budgets.ts
import { eq } from 'drizzle-orm';
import { createBudget, DEFAULT_LIMITS } from '../../src/lib/server/ai/budget';
import { createDbUsageStore } from '../../src/lib/server/ai/store';
import { createArtServer, type ArtLimits } from '../../src/lib/server/art/serve';
import { usage } from '../../src/lib/server/db/schema';
import { connect } from '../ingest/lib';

const db = connect();
const store = createDbUsageStore(db);
const FUTURE = new Date('2099-01-01T12:00:00Z');
const DAY = '2099-01-01';
const results: Array<{ name: string; ok: boolean; detail: string }> = [];
const check = (name: string, ok: boolean, detail: string) => results.push({ name, ok, detail });
const img = () =>
	Promise.resolve(
		new Response(new Uint8Array(5000), { status: 200, headers: { 'content-type': 'image/webp' } })
	);

/** `instances` separate server objects (own in-flight and per-address state) sharing only the database. */
const servers = (limits: Partial<ArtLimits>, instances = 4) =>
	Array.from({ length: instances }, () =>
		createArtServer({
			store,
			now: () => FUTURE,
			limits: { perIpPerMinute: 10_000, ...limits },
			lookup: (id) =>
				Promise.resolve(`https://media.trakt.tv/movies/${id.slice(1)}/medium/poster.webp`),
			fetch: img
		})
	);
const burst = (srv: ReturnType<typeof servers>, n: number, ip: (i: number) => string) =>
	Promise.all(
		Array.from(
			{ length: n },
			async (_, i) =>
				(
					await srv[i % srv.length]({
						id: `Q${1000 + i}`,
						kind: 'poster',
						pathname: `/art/Q${1000 + i}/poster`,
						hasQuery: false,
						ip: ip(i)
					})
				).status
		)
	);
const counter = async (scope: string) => await store.get(scope, DAY);

try {
	await db.delete(usage).where(eq(usage.day, DAY));

	// 1. Daily provider budget: 80 distinct images from 4 instances at once, budget 12.
	let codes = await burst(
		servers({ dailyUpstream: 12, perMinuteUpstream: 10_000, perIpDailyUpstream: 10_000 }),
		80,
		(i) => `c${i}`
	);
	let served = codes.filter((c) => c === 200).length;
	check(
		'daily budget never exceeded (80 concurrent, cap 12)',
		served <= 12,
		`served ${served}, counter ${await counter('art-up')}`
	);
	check(
		'counter equals what was served (refusals rolled back)',
		(await counter('art-up')) === served,
		`${await counter('art-up')} vs ${served}`
	);
	const live1 = served;

	// 2. Per-client budget: one client, 60 concurrent distinct images, cap 5.
	await db.delete(usage).where(eq(usage.day, DAY));
	codes = await burst(
		servers({ perIpDailyUpstream: 5, dailyUpstream: 10_000, perMinuteUpstream: 10_000 }),
		60,
		() => 'same-client'
	);
	served = codes.filter((c) => c === 200).length;
	check(
		'per-client cap never exceeded (60 concurrent, cap 5)',
		served <= 5,
		`served ${served}, refused ${codes.filter((c) => c === 429).length} with 429`
	);
	check(
		'every refusal for the client is an uncached 429',
		codes.every((c) => c === 200 || c === 429),
		JSON.stringify([...new Set(codes)])
	);

	// 3. Per-minute budget.
	await db.delete(usage).where(eq(usage.day, DAY));
	codes = await burst(
		servers({ perMinuteUpstream: 7, dailyUpstream: 10_000, perIpDailyUpstream: 10_000 }),
		50,
		(i) => `m${i}`
	);
	served = codes.filter((c) => c === 200).length;
	check('per-minute cap never exceeded (50 concurrent, cap 7)', served <= 7, `served ${served}`);

	// 4. Same image requested 40 times at once across 4 instances: at most one provider fetch per instance.
	await db.delete(usage).where(eq(usage.day, DAY));
	const srv = servers({}, 4);
	const same = await Promise.all(
		Array.from({ length: 40 }, (_, i) =>
			srv[i % 4]({
				id: 'Q77',
				kind: 'poster',
				pathname: '/art/Q77/poster',
				hasQuery: false,
				ip: `s${i}`
			})
		)
	);
	check(
		'one image, 40 concurrent callers, 4 instances: at most 4 provider fetches',
		(await counter('art-up')) <= 4 && same.every((r) => r.status === 200),
		`provider fetches ${await counter('art-up')}`
	);

	// 5. AI: per-address limit 3, then the shared neuron budget, under concurrency.
	await db.delete(usage).where(eq(usage.day, DAY));
	const ai = createBudget(store, { ...DEFAULT_LIMITS, ipTurnsPerDay: 3 }, () => FUTURE);
	let r = await Promise.all(
		Array.from({ length: 25 }, () => ai.reserve({ ipHash: 'one-address' }))
	);
	const okIp = r.filter((x) => x.ok).length;
	check(
		'AI per-address limit never exceeded (25 concurrent, cap 3)',
		okIp <= 3,
		`reserved ${okIp}`
	);
	await db.delete(usage).where(eq(usage.day, DAY));
	const ai2 = createBudget(
		store,
		{ ...DEFAULT_LIMITS, dailyNeuronBudget: 1000, reserveNeurons: 350, userTurnsPerDay: 99 },
		() => FUTURE
	);
	r = await Promise.all(
		Array.from({ length: 30 }, (_, i) => ai2.reserve({ userId: `u${i}`, ipHash: `i${i}` }))
	);
	const okN = r.filter((x) => x.ok).length;
	check(
		'AI neuron budget never exceeded (30 concurrent users, 1000 / 350)',
		okN <= 2,
		`reserved ${okN} of max 2`
	);
	check(
		'AI neuron counter is consistent',
		(await store.get('neurons', DAY)) <= 1000,
		`${await store.get('neurons', DAY)}`
	);
	console.log(JSON.stringify({ liveness: { dailyBudgetServed: live1, of: 12 } }));
} finally {
	await db.delete(usage).where(eq(usage.day, DAY));
}
for (const x of results) console.log(`${x.ok ? 'PASS' : 'FAIL'}  ${x.name}  [${x.detail}]`);
process.exitCode = results.every((x) => x.ok) ? 0 : 1;
