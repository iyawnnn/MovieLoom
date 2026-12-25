// Text for the home hero: a one-line synopsis and the top-billed cast of each featured film. Data only, never hand-picked.
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../db/types';
import { credits, films, people } from '../db/schema';

export interface HeroDetail {
	overview: string | null;
	cast: string[];
	castTotal: number;
}

const OVERVIEW_MAX = 240;
const CAST_SHOWN = 4;

export async function getHeroDetails(db: Db, ids: string[]): Promise<Record<string, HeroDetail>> {
	if (!ids.length) return {};
	const [text, cast] = await Promise.all([
		db.select({ id: films.id, synopsis: films.synopsis }).from(films).where(inArray(films.id, ids)),
		db
			.select({ filmId: credits.filmId, name: people.name })
			.from(credits)
			.innerJoin(people, eq(people.id, credits.personId))
			.where(and(inArray(credits.filmId, ids), eq(credits.role, 'cast')))
			.orderBy(sql`${credits.billing} asc nulls last`, asc(people.name))
	]);
	const out: Record<string, HeroDetail> = {};
	for (const id of ids) out[id] = { overview: null, cast: [], castTotal: 0 };
	for (const t of text) {
		const s = t.synopsis?.trim();
		if (s) out[t.id].overview = s.length > OVERVIEW_MAX ? s.slice(0, OVERVIEW_MAX).trim() + '…' : s;
	}
	for (const c of cast) {
		const d = out[c.filmId];
		d.castTotal++;
		if (d.cast.length < CAST_SHOWN) d.cast.push(c.name);
	}
	return out;
}
