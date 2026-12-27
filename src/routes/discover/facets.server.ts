import { sql } from 'drizzle-orm';
import { films } from '../../lib/server/db/schema';
import type { MediaScope } from '../../lib/types';
import type { Db } from '../../lib/server/db/types';
import { visible, type CatalogOptions } from '../../lib/server/catalog/common';

type Facets = { genres: string[]; countries: string[]; languages: string[]; decades: number[] };
// Four full scans per request would let a script spend database time through /discover; the options change only when the
// catalog does, so one copy of each scope per server instance is kept for ten minutes. shortcut: per instance, not shared.
const cache = new Map<MediaScope, { at: number; value: Facets }>();
const FRESH_MS = 10 * 60_000;

/** Filter choices that exist in the visible catalog, so no option leads to an empty page. */
export async function facets(db: Db, o: CatalogOptions): Promise<Facets> {
	const kind = o.kind ?? 'film';
	const held = cache.get(kind);
	if (held && Date.now() - held.at < FRESH_MS) return held.value;
	const value = await load(db, o);
	cache.set(kind, { at: Date.now(), value });
	return value;
}

async function load(db: Db, o: CatalogOptions): Promise<Facets> {
	const list = async (col: unknown, order = sql`v`) => {
		const r = (await db.execute(
			sql`select v from ${films}, unnest(${col}) as v where ${visible(o)} group by v order by ${order}`
		)) as { rows: { v: string }[] };
		return r.rows.map((x) => x.v);
	};
	const [genres, countries, languages, years] = await Promise.all([
		// Common genres first: by name, the list of nearly 300 opens on labels few titles carry.
		list(films.genres, sql`count(*) desc, v`),
		list(films.countries),
		list(films.languages),
		db.execute(
			sql`select distinct (year / 10) * 10 as d from ${films} where year is not null and ${visible(o)} order by d`
		) as Promise<{ rows: { d: number }[] }>
	]);
	return {
		genres,
		countries,
		languages,
		decades: years.rows.map((r) => Number(r.d))
	};
}
