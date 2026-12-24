// Bounded catalog repairs from Wikidata, both resumable and idempotent.
//   top-up:   films with at least --min-links editions that the catalog lacks (3 per import, as the on-demand path does)
//   directors: films with no director credit, filled from the entity's P57 claims (the SPARQL path misses some films)
//   node --env-file=.env node_modules/tsx/dist/cli.mjs scripts/ingest/repair.ts top-up|directors [--min-links 30] [--limit 200]
import { sql } from 'drizzle-orm';
import { credits, people } from '../../src/lib/server/db/schema';
import { importFilms } from '../../src/lib/server/ingest/ondemand';
import { notableFilmIds } from '../../src/lib/server/ingest/notable';
import { arg, connect, live, userAgent } from './lib';

const db = connect();
const l = live();
const net = { ...l, userAgent: userAgent(), retries: 2 };
const ua = userAgent();
const mode = process.argv[2];

async function api<T>(params: string): Promise<T> {
	for (let attempt = 0; attempt < 3; attempt++) {
		const res = await l.fetch(`https://www.wikidata.org/w/api.php?format=json&${params}`, {
			headers: { 'user-agent': ua }
		});
		if (res.ok) return (await res.json()) as T;
		await l.sleep(2000 * (attempt + 1));
	}
	throw new Error('wikidata api failed');
}

if (mode === 'top-up') {
	const all = await notableFilmIds(Number(arg('min-links', '30')), net);
	const have = new Set(
		((await db.execute(sql`select id from films`)) as { rows: { id: string }[] }).rows.map(
			(r) => r.id
		)
	);
	const missing = all.filter((id) => !have.has(id)).slice(0, Number(arg('limit', '200')));
	console.log(`notable ${all.length}, missing ${missing.length}`);
	let imported = 0;
	for (let i = 0; i < missing.length; i += 3) {
		try {
			imported += (await importFilms(db, missing.slice(i, i + 3), net)).length;
		} catch (e) {
			console.log(
				'batch failed',
				(e as Error).message.slice(0, 80),
				String((e as { cause?: unknown }).cause).slice(0, 200)
			);
		}
		await l.sleep(1500);
	}
	console.log(
		`imported ${imported}, requests ${l.stats.requests}`,
		JSON.stringify(l.stats.byStatus)
	);
} else if (mode === 'directors') {
	const rows = (
		(await db.execute(sql`
			select f.id from films f
			where f.tier <> 'C' and not exists (select 1 from credits c where c.film_id = f.id and c.role = 'director')
			order by coalesce((f.src #>> '{sitelinks,value}')::int, 0) desc limit ${Number(arg('limit', '600'))}`)) as {
			rows: { id: string }[];
		}
	).rows.map((r) => r.id);
	console.log(`films without a director: ${rows.length}`);
	type Claims = {
		entities: Record<
			string,
			{
				claims?: {
					P57?: { rank?: string; mainsnak?: { datavalue?: { value?: { id?: string } } } }[];
				};
			}
		>;
	};
	const pairs: [string, string][] = [];
	for (let i = 0; i < rows.length; i += 50) {
		const j = await api<Claims>(
			`action=wbgetentities&props=claims&ids=${rows.slice(i, i + 50).join('|')}`
		);
		for (const [fid, e] of Object.entries(j.entities ?? {}))
			for (const c of e.claims?.P57 ?? []) {
				const pid = c.mainsnak?.datavalue?.value?.id;
				if (pid && c.rank !== 'deprecated') pairs.push([fid, pid]);
			}
		await l.sleep(300);
	}
	const known = new Set(
		((await db.execute(sql`select id from people`)) as { rows: { id: string }[] }).rows.map(
			(r) => r.id
		)
	);
	const newIds = [...new Set(pairs.map((p) => p[1]))].filter((p) => !known.has(p));
	type Labels = { entities: Record<string, { labels?: { en?: { value: string } } }> };
	const names = new Map<string, string>();
	for (let i = 0; i < newIds.length; i += 50) {
		const j = await api<Labels>(
			`action=wbgetentities&props=labels&languages=en&languagefallback=1&ids=${newIds.slice(i, i + 50).join('|')}`
		);
		for (const [pid, e] of Object.entries(j.entities ?? {}))
			if (e.labels?.en?.value) names.set(pid, e.labels.en.value);
		await l.sleep(300);
	}
	const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
	if (names.size)
		await db
			.insert(people)
			.values(
				[...names].map(([id, name]) => ({
					id,
					name,
					searchText: norm(name),
					src: { name: { source: 'wikidata', at: new Date().toISOString().slice(0, 10) } }
				}))
			)
			.onConflictDoNothing();
	const have = new Set([...known, ...names.keys()]);
	const creditRows = pairs
		.filter(([, p]) => have.has(p))
		.map(([filmId, personId]) => ({ filmId, personId, role: 'director' as const }));
	if (creditRows.length) await db.insert(credits).values(creditRows).onConflictDoNothing();
	console.log(
		`claims ${pairs.length}, new people ${names.size}, director credits added ${creditRows.length}, requests ${l.stats.requests}`,
		JSON.stringify(l.stats.byStatus)
	);
} else throw new Error('usage: repair.ts top-up|directors');
process.exit(0);
