import { sql } from 'drizzle-orm';
import { MAIN_GENRES } from '../../lib/genres';
import { inGenre, originalLanguage } from '../../lib/server/catalog/browse';
import { ratingVotesCol } from '../../lib/server/catalog/quality';
import { visible } from '../../lib/server/catalog/common';
import { films } from '../../lib/server/db/schema';
import type { Db } from '../../lib/server/db/types';
import type { MediaKind } from '../../lib/types';

export interface Facets {
	genres: string[];
	/** Every year that has titles, newest first. */
	years: number[];
	languages: { value: string; label: string }[];
	/** Audience scores are known (TMDB is on). */
	rated: boolean;
}
// Full scans on every request would let a script spend database time through /discover; the options change only when the
// catalog does, so one copy per server instance is kept for ten minutes. shortcut: per instance, not shared.
const cache = new Map<MediaKind, { at: number; value: Facets }>();
const FRESH_MS = 10 * 60_000;

/** Filter choices that exist in the visible catalog, so no single option leads to an empty page. */
export async function facets(db: Db, kind: MediaKind): Promise<Facets> {
	const held = cache.get(kind);
	if (held && Date.now() - held.at < FRESH_MS) return held.value;
	const value = await load(db, kind);
	cache.set(kind, { at: Date.now(), value });
	return value;
}

// TMDB's codes that Intl reads differently, or not at all.
const NAMES: Record<string, string> = {
	tl: 'Filipino / Tagalog',
	cn: 'Cantonese',
	zh: 'Mandarin',
	sh: 'Serbo-Croatian'
};
const names = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' });
export function languageName(code: string): string | undefined {
	try {
		return NAMES[code] ?? names.of(code);
	} catch {
		return undefined;
	}
}

async function load(db: Db, kind: MediaKind): Promise<Facets> {
	const where = visible({ kind });
	const [genres, years, languages] = await Promise.all([
		db.execute(
			sql`select ${sql.join(
				MAIN_GENRES.map((g, i) => sql`bool_or(${inGenre(g)}) as ${sql.identifier(`g${i}`)}`),
				sql`, `
			)}, bool_or(${ratingVotesCol} >= 5) as rated from ${films} where ${where}`
		) as unknown as Promise<{ rows: Record<string, boolean>[] }>,
		db.execute(
			sql`select distinct year as y from ${films} where year <= extract(year from current_date) and ${where} order by 1 desc`
		) as unknown as Promise<{ rows: { y: number }[] }>,
		db.execute(
			sql`select ${originalLanguage} as l from ${films} where ${where} group by 1 order by count(*) desc, 1`
		) as unknown as Promise<{ rows: { l: string | null }[] }>
	]);
	const has = genres.rows[0] ?? {};
	return {
		genres: MAIN_GENRES.filter((_, i) => has[`g${i}`]),
		years: years.rows.map((r) => Number(r.y)),
		languages: languages.rows.flatMap(({ l }) => {
			const label = l && languageName(l);
			return label ? [{ value: l, label }] : [];
		}),
		rated: !!has.rated
	};
}
