import { inArray, sql } from 'drizzle-orm';
import type { FilmSummary } from '../../types';
import { films } from '../db/schema';
import type { Db } from '../db/types';
import { summaryCols, toSummary } from './common';

/** Summaries for known ids, in the order asked. Tier C is never returned. */
export async function filmsByIds(db: Db, ids: string[]): Promise<FilmSummary[]> {
	if (!ids.length) return [];
	const rows = await db
		.select(summaryCols)
		.from(films)
		.where(sql`${films.tier} <> 'C' and ${inArray(films.id, ids.slice(0, 100))}`);
	const by = new Map(rows.map((r) => [r.id, toSummary(r)]));
	return ids.flatMap((id) => (by.has(id) ? [by.get(id)!] : []));
}
