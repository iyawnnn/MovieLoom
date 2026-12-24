// Canon import (CP-06, FR-D4). Canon is data, never code: rows come from data/canon.csv and are accepted only with a
// reason and an https source on an allowed reference host. Anything else is rejected, not guessed.
import { inArray, sql } from 'drizzle-orm';
import * as s from '../db/schema';
import type { Db } from '../db/types';

export type CanonRow = { qid: string; reason: string; sourceUrl: string; mature: boolean };

const WIKI_HOST = /^(?:[a-z-]+\.)?(?:wikipedia|wikidata)\.org$/;
const PRESS = new Map([
	['philstar.com', 'Philstar'],
	['pep.ph', 'PEP']
]);
const MTRCB_NON_ADULT = /^MTRCB rated (?:G|PG|PG-13|R-13|R-16|SPG) as reported by (Philstar|PEP)$/;
const QID = /^Q\d+$/;

/** Split one CSV line; a field may be double-quoted to hold commas. */
const fields = (line: string) =>
	[...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)]
		.slice(0, 4)
		.map((m) => m[1].replace(/^"|"$/g, '').replaceAll('""', '"').trim());

export function parseCanonCsv(text: string): {
	rows: CanonRow[];
	rejected: { line: number; why: string }[];
} {
	const rows: CanonRow[] = [];
	const rejected: { line: number; why: string }[] = [];
	text
		.split(/\r?\n/)
		.slice(1)
		.forEach((raw, i) => {
			if (!raw.trim()) return;
			const line = i + 2;
			const [qid, reason, sourceUrl, mature] = fields(raw);
			let why = '';
			let host = '';
			try {
				const u = new URL(sourceUrl);
				if (u.protocol === 'https:') host = u.hostname;
			} catch {
				// not a URL: host stays empty
			}
			const publisher = PRESS.get(host.replace(/^www\./, ''));
			if (!QID.test(qid)) why = 'qid is not a Wikidata id';
			else if (!reason) why = 'missing reason';
			else if (!WIKI_HOST.test(host) && !publisher)
				why = 'source_url must be https on Wikipedia, Wikidata, Philstar or PEP';
			else if (publisher && MTRCB_NON_ADULT.exec(reason)?.[1] !== publisher)
				why = 'press source requires an explicit non-adult MTRCB rating from that publisher';
			else if (mature !== 'true' && mature !== 'false') why = 'mature must be true or false';
			if (why) rejected.push({ line, why });
			else rows.push({ qid, reason, sourceUrl, mature: mature === 'true' });
		});
	return { rows, rejected };
}

/** Upserts canon for films already ingested; rows for unknown films are returned, not created. */
export async function importCanon(
	db: Db,
	rows: CanonRow[]
): Promise<{ imported: number; missing: string[] }> {
	if (!rows.length) return { imported: 0, missing: [] };
	const known = new Set(
		(
			await db
				.select({ id: s.films.id })
				.from(s.films)
				.where(
					inArray(
						s.films.id,
						rows.map((r) => r.qid)
					)
				)
		).map((f) => f.id)
	);
	const ok = rows.filter((r) => known.has(r.qid));
	if (ok.length)
		await db
			.insert(s.canon)
			.values(
				ok.map((r) => ({
					filmId: r.qid,
					reason: r.reason,
					sourceUrl: r.sourceUrl,
					mature: r.mature,
					addedBy: 'data/canon.csv'
				}))
			)
			.onConflictDoUpdate({
				target: s.canon.filmId,
				set: {
					reason: sql`excluded."reason"`,
					sourceUrl: sql`excluded."source_url"`,
					mature: sql`excluded."mature"`
				}
			});
	return { imported: ok.length, missing: rows.filter((r) => !known.has(r.qid)).map((r) => r.qid) };
}
