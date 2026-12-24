// Fetches the English Wikipedia lead paragraph for catalog films into film_text (CC BY-SA 4.0: shown with attribution and a
// link, used for similarity and embeddings). Bounded and resumable: only films without a row, most notable first.
//   node --env-file=.env node_modules/tsx/dist/cli.mjs scripts/ingest/film-text.ts [--limit 6000]
// Requests are serial with a pause: ~1 Wikidata call per 50 films, ~1 Wikipedia call per 20 films.
import { sql } from 'drizzle-orm';
import { filmText } from '../../src/lib/server/db/schema';
import { arg, connect, live, userAgent } from './lib';

const db = connect();
const net = live();
const ua = userAgent();
const PAUSE = 250;
const MAX_LEAD = 1400;

interface Entities {
	entities?: Record<string, { sitelinks?: { enwiki?: { title: string } } }>;
}
interface Extracts {
	query?: {
		normalized?: { from: string; to: string }[];
		redirects?: { from: string; to: string }[];
		pages?: Record<string, { title: string; extract?: string }>;
	};
}
async function getJson<T>(url: string): Promise<T> {
	for (let attempt = 0; attempt < 3; attempt++) {
		const res = await net.fetch(url, { headers: { 'user-agent': ua, accept: 'application/json' } });
		if (res.ok) return (await res.json()) as T;
		if (res.status === 429 || res.status >= 500) await net.sleep(2000 * (attempt + 1));
		else throw new Error(`HTTP ${res.status}`);
	}
	throw new Error('gave up');
}

const limit = Number(arg('limit', '6000'));
const todo = (
	(await db.execute(sql`
		select f.id from films f
		where f.tier <> 'C' and not exists (select 1 from film_text t where t.film_id = f.id)
		order by coalesce((f.src #>> '{sitelinks,value}')::int, 0) desc, f.id
		limit ${limit}`)) as { rows: { id: string }[] }
).rows;
console.log(`films to try: ${todo.length}`);

let saved = 0;
let noArticle = 0;
for (let i = 0; i < todo.length; i += 50) {
	const ids = todo.slice(i, i + 50).map((r) => r.id);
	const ent = await getJson<Entities>(
		`https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=sitelinks&sitefilter=enwiki&ids=${ids.join('|')}`
	);
	await net.sleep(PAUSE);
	const titleOf = new Map<string, string>();
	for (const id of ids) {
		const t = ent.entities?.[id]?.sitelinks?.enwiki?.title;
		if (t) titleOf.set(id, t);
	}
	noArticle += ids.length - titleOf.size;
	const pairs = [...titleOf];
	for (let j = 0; j < pairs.length; j += 20) {
		const chunk = pairs.slice(j, j + 20);
		const q = await getJson<Extracts>(
			`https://en.wikipedia.org/w/api.php?action=query&format=json&prop=extracts&exintro=1&explaintext=1&exlimit=20&redirects=1&titles=${encodeURIComponent(chunk.map((c) => c[1]).join('|'))}`
		);
		await net.sleep(PAUSE);
		const alias = new Map<string, string>(); // requested title -> final page title
		for (const n of q.query?.normalized ?? []) alias.set(n.from, n.to);
		for (const n of q.query?.redirects ?? []) alias.set(n.from, n.to);
		const byTitle = new Map<string, string>();
		for (const p of Object.values(q.query?.pages ?? {}))
			if (p.extract) byTitle.set(p.title, p.extract);
		const rows = chunk.flatMap(([filmId, title]) => {
			let t = title;
			for (let k = 0; k < 3 && alias.has(t); k++) t = alias.get(t)!;
			const lead = byTitle.get(t)?.replace(/\s+/g, ' ').trim().slice(0, MAX_LEAD);
			if (!lead) return [];
			return [
				{
					filmId,
					lead,
					pageTitle: t,
					pageUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(t.replace(/ /g, '_'))}`
				}
			];
		});
		if (rows.length) await db.insert(filmText).values(rows).onConflictDoNothing();
		saved += rows.length;
	}
	if ((i / 50) % 10 === 0)
		console.log(`${Math.min(i + 50, todo.length)}/${todo.length} saved ${saved}`);
}
console.log(
	`done: saved ${saved}, no enwiki article ${noArticle}, requests ${net.stats.requests}`,
	JSON.stringify(net.stats.byStatus)
);
