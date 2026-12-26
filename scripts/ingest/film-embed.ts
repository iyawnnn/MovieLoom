// Embeds catalog films (labels plus Wikipedia lead) with BGE-M3 into film_embeddings. Resumable: skips films whose document
// is unchanged. Estimated neurons are added to the shared daily counter, and the run stops at --max-neurons.
//   node --env-file=.env node_modules/tsx/dist/cli.mjs scripts/ingest/film-embed.ts [--max-neurons 2500] [--limit 6000]
import { sql } from 'drizzle-orm';
import { createDbUsageStore } from '../../src/lib/server/ai/store';
import {
	docHash,
	embed,
	embedText,
	EMBED_MODEL,
	estimateNeurons,
	vectorLiteral
} from '../../src/lib/server/ai/embed';
import { arg, connect, live, need } from './lib';

const db = connect();
const net = live();
const store = createDbUsageStore(db);
const maxNeurons = Number(arg('max-neurons', '2500'));
const limit = Number(arg('limit', '6000'));
// With TMDB off the documents are built from Wikidata and Wikipedia only, so rerunning this after switching it off
// rebuilds every changed embedding without TMDB (about 2,000 neurons for the whole catalog).
const useTmdb = process.env.TMDB_ENABLED === 'true';
const day = new Date().toISOString().slice(0, 10);

interface Row {
	id: string;
	title: string;
	title_original: string;
	title_en: string | null;
	year: number | null;
	genres: string[];
	countries: string[];
	director: string | null;
	lead: string | null;
	tmdb_overview: string | null;
	tmdb_genres: string[] | null;
	tmdb_keywords: string[] | null;
	doc_hash: string | null;
}
const rows = (
	(await db.execute(sql`
	select f.id, coalesce(f.title_en, f.title_original) as title, f.title_original, f.title_en, f.year, f.genres, f.countries,
	  (select p.name from credits c join people p on p.id = c.person_id where c.film_id = f.id and c.role = 'director' limit 1) as director,
	  t.lead, m.overview as tmdb_overview, m.genres as tmdb_genres, m.keywords as tmdb_keywords, e.doc_hash
	from films f
	left join film_text t on t.film_id = f.id
	left join film_tmdb m on m.film_id = f.id and not m.adult and ${useTmdb}
	left join film_embeddings e on e.film_id = f.id
	where f.tier <> 'C'
	order by coalesce((f.src #>> '{sitelinks,value}')::int, 0) desc, f.id
	limit ${limit}`)) as { rows: Row[] }
).rows;

const work = rows
	.map((r) => {
		const text = embedText({
			...r,
			titleOriginal: r.title_en && r.title_en !== r.title_original ? r.title_original : null,
			lead: r.lead,
			tmdb: r.tmdb_genres
				? { overview: r.tmdb_overview, genres: r.tmdb_genres, keywords: r.tmdb_keywords ?? [] }
				: null
		});
		return { id: r.id, text, hash: docHash(text), had: r.doc_hash };
	})
	.filter((w) => w.hash !== w.had);
console.log(`films ${rows.length}, to embed ${work.length}`);

let spent = 0;
let done = 0;
const accountId = need('CF_ACCOUNT_ID');
const token = need('CF_API_TOKEN');
for (let i = 0; i < work.length; i += 20) {
	const batch = work.slice(i, i + 20);
	const cost = estimateNeurons(batch.map((b) => b.text));
	if (spent + cost > maxNeurons) {
		console.log(`stopping at the ${maxNeurons} neuron cap`);
		break;
	}
	await store.increment('neurons', day, cost);
	spent += cost;
	const vectors = await embed(
		{ accountId, token, fetch: net.fetch },
		batch.map((b) => b.text)
	);
	for (const [k, b] of batch.entries()) {
		await db.execute(sql`
			insert into film_embeddings (film_id, model, doc_hash, embedding)
			values (${b.id}, ${EMBED_MODEL}, ${b.hash}, ${vectorLiteral(vectors[k])}::vector)
			on conflict (film_id) do update
			set model = excluded.model, doc_hash = excluded.doc_hash, embedding = excluded.embedding, created_at = now()`);
		done++;
	}
	if ((i / 20) % 10 === 0) console.log(`${done}/${work.length}, ~${spent} neurons`);
	await net.sleep(200);
}
console.log(
	`done: embedded ${done}, ~${spent} neurons charged to ${day}, requests ${net.stats.requests}`
);
