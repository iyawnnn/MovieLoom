// Fills the `related` table from stored facts (series, directors, genres, cast). Tier C films never take part.
// Edges are upserted, so a rerun after an ingest only adds or re-scores. Stale edges to films that later became
// tier C are hidden at read time by the catalog's tier rules.
import { and, eq, ne, sql } from 'drizzle-orm';
import * as s from '../db/schema';
import type { Db } from '../db/types';
import { buildRelated, type RelFilm } from './related';

const CHUNK = 500;

export async function refreshRelated(
	db: Db,
	limit = 20
): Promise<{ films: number; edges: number }> {
	const films = await db
		.select({
			id: s.films.id,
			tier: s.films.tier,
			mature: s.films.mature,
			year: s.films.year,
			genres: s.films.genres
		})
		.from(s.films)
		// Films only: a show's neighbours come from TMDB's recommendations, and a film and a show are never offered as alike.
		.where(and(ne(s.films.tier, 'C'), eq(s.films.kind, 'film')));
	const byId = new Map<string, RelFilm>(
		films.map((f) => [
			f.id,
			{
				id: f.id,
				tier: f.tier,
				mature: f.mature,
				year: f.year,
				genres: f.genres ?? [],
				directors: [],
				cast: [],
				seriesIds: []
			}
		])
	);
	for (const c of await db.select().from(s.credits)) {
		const f = byId.get(c.filmId);
		if (!f) continue;
		if (c.role === 'director') f.directors.push(c.personId);
		else if (c.role === 'cast' && (c.billing ?? 99) <= 5) f.cast.push(c.personId);
	}
	for (const m of await db.select().from(s.seriesMembers))
		byId.get(m.filmId)?.seriesIds.push(m.seriesId);

	const edges = buildRelated([...byId.values()], {}, limit);
	for (let i = 0; i < edges.length; i += CHUNK) {
		await db
			.insert(s.related)
			.values(edges.slice(i, i + CHUNK))
			.onConflictDoUpdate({
				target: [s.related.filmId, s.related.relatedId, s.related.source],
				set: { score: sql`excluded.score` }
			});
	}
	return { films: byId.size, edges: edges.length };
}
