// Joins the two ids one person can have here: Wikidata's (film credits) and TMDB's (credits read from TMDB, mostly shows).
// Wikidata records a person's TMDB id, so the join is by id, never by name. The answer is kept in people.src.sameAs; null means
// asked and not known.
import { sql } from 'drizzle-orm';
import type { Db } from '../db/types';
import { runSparql, type SparqlOptions } from './wikidata';

const BATCH = 400;

export async function linkPeople(db: Db, o: SparqlOptions & { max?: number }) {
	const { rows } = (await db.execute(sql`
		select id from people where id ~ '^T[0-9]+$' and not (src ? 'sameAs') order by id limit ${o.max ?? 20_000}`)) as {
		rows: { id: string }[];
	};
	const at = new Date(o.now()).toISOString().slice(0, 10);
	let linked = 0;
	for (let i = 0; i < rows.length; i += BATCH) {
		const ids = rows.slice(i, i + BATCH).map((r) => r.id);
		const found = new Map<string, Set<string>>();
		for (const b of await runSparql(
			`select ?p ?t where { values ?t { ${ids.map((x) => `"${x.slice(1)}"`).join(' ')} } ?p wdt:P4985 ?t }`,
			o
		)) {
			const q = /Q\d+$/.exec(b.p.value)?.[0];
			const id = `T${b.t.value}`;
			if (q) found.set(id, (found.get(id) ?? new Set()).add(q));
		}
		// Two items claiming one TMDB id: nobody can say which is right, so neither is used.
		const pairs = ids.map((id) => {
			const q = [...(found.get(id) ?? [])];
			return { id, q: q.length === 1 ? q[0] : null };
		});
		linked += pairs.filter((p) => p.q).length;
		await db.execute(sql`
			update people p set src = p.src || jsonb_build_object('sameAs', jsonb_build_object('value', x.q, 'source', 'wikidata', 'at', ${at}::text))
			from jsonb_to_recordset(${JSON.stringify(pairs)}::jsonb) as x(id text, q text) where p.id = x.id`);
	}
	return { asked: rows.length, linked };
}
