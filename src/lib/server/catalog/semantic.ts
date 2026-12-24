// Embedding search over film_embeddings (pgvector, exact scan: 5.6k rows is a few ms and an index would cost accuracy).
// `embedQuery` is injected so tests and the benchmark run without Workers AI; the production one is in ai/embed.ts.
import { and, sql, type SQL } from 'drizzle-orm';
import type { FilmSummary } from '../../types';
import { films } from '../db/schema';
import type { Db } from '../db/types';
import { summaryCols, toSummary, visible, type CatalogOptions } from './common';

export type QueryEmbedder = (text: string) => Promise<number[] | null>;
export interface SemanticHit {
	film: FilmSummary;
	/** Cosine similarity, 0..1 for text embeddings of this kind. */
	sim: number;
	notable: number;
}

export interface SemanticOptions extends CatalogOptions {
	/** Extra constraints (era, origin, runtime, exclusions) on the same `films` table. */
	where?: SQL[];
	limit?: number;
}

export async function semanticSearch(
	db: Db,
	vector: number[],
	o: SemanticOptions = {}
): Promise<SemanticHit[]> {
	const lit = `[${vector.map((x) => Number(x.toFixed(6))).join(',')}]`;
	const dist = sql<number>`(select e.embedding <=> ${lit}::vector from film_embeddings e where e.film_id = ${films.id})`;
	const rows = await db
		.select({
			...summaryCols,
			dist,
			notable: sql<number>`coalesce((${films.src}->'sitelinks'->>'value')::int, 0)`
		})
		.from(films)
		.where(
			and(
				visible(o),
				sql`exists (select 1 from film_embeddings e where e.film_id = ${films.id})`,
				// A film with neither labels nor a lead embeds as little more than its title and sits near every vague request.
				sql`(cardinality(${films.genres}) > 0 or exists (select 1 from film_text t where t.film_id = ${films.id}))`,
				...(o.where ?? [])
			)
		)
		.orderBy(dist)
		.limit(Math.min(o.limit ?? 30, 100));
	return rows.map(({ dist: d, notable, ...r }) => ({
		film: toSummary(r),
		sim: 1 - Number(d),
		notable: Number(notable)
	}));
}

/** Notability nudges a close call toward the better-documented film; similarity still decides. */
export const hybridScore = (h: SemanticHit) => h.sim + 0.015 * Math.min(Math.log(1 + h.notable), 7);
/** Below this the request matched nothing in particular (measured: nonsense text tops out near 0.43, real requests 0.55+). */
export const MIN_SIM = 0.5;
