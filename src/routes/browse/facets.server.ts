import { sql } from 'drizzle-orm';
import { films } from '../../lib/server/db/schema';
import type { Db } from '../../lib/server/db/types';
import { visible, type CatalogOptions } from '../../lib/server/catalog/common';

/** Filter choices that exist in the visible catalog, so no option leads to an empty page. */
export async function facets(db: Db, o: CatalogOptions) {
	const list = async (col: unknown) => {
		const r = (await db.execute(
			sql`select distinct v from ${films}, unnest(${col}) as v where ${visible(o)} order by v`
		)) as { rows: { v: string }[] };
		return r.rows.map((x) => x.v);
	};
	const [genres, countries, languages, years] = await Promise.all([
		list(films.genres),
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
