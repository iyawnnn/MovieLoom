// What a recommendation card says under the title: a short, spoiler-free overview and the runtime. TMDB's overview while TMDB
// is on (it is written as a blurb), else the Wikipedia lead, else the catalog's own line. One query per source for all picks.
import { inArray } from 'drizzle-orm';
import type { Db } from '../db/types';
import { filmText, filmTmdb, films } from '../db/schema';
import { tmdbEnabled } from '../providers';

export interface PickDetail {
	overview: string | null;
	runtime: number | null;
}

const MAX = 230;

/** The first sentences that fit: never cut mid-sentence unless the first sentence alone is longer. */
export function clipOverview(text: string): string {
	const t = text.replace(/\s+/g, ' ').trim();
	if (t.length <= MAX) return t;
	const cut = t.slice(0, MAX);
	const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
	return stop > 80 ? cut.slice(0, stop + 1) : cut.slice(0, cut.lastIndexOf(' ')) + '…';
}

export async function getPickDetails(db: Db, ids: string[]): Promise<Record<string, PickDetail>> {
	const out: Record<string, PickDetail> = {};
	if (!ids.length) return out;
	const [base, tmdb, lead] = await Promise.all([
		db
			.select({ id: films.id, runtime: films.runtime, synopsis: films.synopsis })
			.from(films)
			.where(inArray(films.id, ids)),
		tmdbEnabled()
			? db
					.select({ id: filmTmdb.filmId, overview: filmTmdb.overview })
					.from(filmTmdb)
					.where(inArray(filmTmdb.filmId, ids))
			: Promise.resolve([] as { id: string; overview: string | null }[]),
		db
			.select({ id: filmText.filmId, lead: filmText.lead })
			.from(filmText)
			.where(inArray(filmText.filmId, ids))
	]);
	const t = new Map(tmdb.map((r) => [r.id, r.overview?.trim()]));
	const l = new Map(lead.map((r) => [r.id, r.lead?.trim()]));
	for (const b of base) {
		const text = t.get(b.id) || l.get(b.id) || b.synopsis?.trim() || '';
		out[b.id] = { overview: text ? clipOverview(text) : null, runtime: b.runtime };
	}
	return out;
}
