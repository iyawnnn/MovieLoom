// CP-06: apply classifyFilm to every film from stored evidence. Evidence available today: canon rows, Wikidata genres
// and the Trakt certification pointer (films.src.cert). Awards and distributors are not stored yet, so they count as none
// (a known gap: PROGRESS.md CP-04/05/06). A film whose src.tier.source is 'curated' is never touched.
import { inArray, sql } from 'drizzle-orm';
import * as s from '../db/schema';
import type { Db } from '../db/types';
import { classifyFilm, type Tier } from '../policy/tier';

type Src = { cert?: { value?: unknown }; tier?: { source?: string } };

export type TierReport = {
	distribution: Record<Tier, number>;
	changed: number;
	skippedCurated: number;
	/** FR-D5: a downgrade from A to C needs an admin alert. */
	aToC: string[];
};

export async function assignTiers(db: Db, o: { now: () => Date }): Promise<TierReport> {
	const canon = new Map(
		(await db.select({ id: s.canon.filmId, mature: s.canon.mature }).from(s.canon)).map((c) => [
			c.id,
			{ mature: c.mature }
		])
	);
	const rows = await db
		.select({
			id: s.films.id,
			genres: s.films.genres,
			src: s.films.src,
			tier: s.films.tier,
			mature: s.films.mature
		})
		.from(s.films);
	const report: TierReport = {
		distribution: { A: 0, B: 0, C: 0 },
		changed: 0,
		skippedCurated: 0,
		aToC: []
	};
	const moves = new Map<string, { ids: string[]; tier: Tier; mature: boolean }>();
	for (const f of rows) {
		const src = f.src as Src;
		if (src.tier?.source === 'curated') {
			report.skippedCurated++;
			report.distribution[f.tier]++;
			continue;
		}
		const value = src.cert?.value;
		const next = classifyFilm(
			{
				id: f.id,
				cert: typeof value === 'string' ? value : null,
				genres: f.genres,
				awards: 0,
				distributors: []
			},
			{ canon, distributors: new Set() }
		);
		report.distribution[next.tier]++;
		if (next.tier === f.tier && next.mature === f.mature) continue;
		report.changed++;
		if (f.tier === 'A' && next.tier === 'C') report.aToC.push(f.id);
		const k = `${next.tier}${next.mature}`;
		moves.set(k, moves.get(k) ?? { ids: [], tier: next.tier, mature: next.mature });
		moves.get(k)!.ids.push(f.id);
	}
	const mark = JSON.stringify({ tier: { source: 'rule', at: o.now().toISOString() } });
	for (const m of moves.values())
		for (let i = 0; i < m.ids.length; i += 500)
			await db
				.update(s.films)
				.set({ tier: m.tier, mature: m.mature, src: sql`${s.films.src} || ${mark}::jsonb` })
				.where(inArray(s.films.id, m.ids.slice(i, i + 500)));
	return report;
}
