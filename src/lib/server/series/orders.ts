// Curated franchise orders are data, not UI code. A group is imported only when it accounts for every stored member.
import { sql } from 'drizzle-orm';
import * as s from '../db/schema';
import type { Db } from '../db/types';

export type SeriesOrderRow = {
	seriesId: string;
	filmId: string;
	ordinal: number;
	orderKind: 'release' | 'story';
	sourceUrl: string;
};

const QID = /^Q\d+$/;
const SOURCE_HOST =
	/^(?:(?:[a-z-]+\.)?(?:wikipedia|wikidata)\.org|(?:www\.)?philnews\.ph|play\.google\.com)$/;
const fields = (line: string) => line.split(',').map((field) => field.trim());

export function parseSeriesOrdersCsv(text: string): {
	rows: SeriesOrderRow[];
	rejected: { line: number; why: string }[];
} {
	const rows: SeriesOrderRow[] = [];
	const rejected: { line: number; why: string }[] = [];
	text
		.split(/\r?\n/)
		.slice(1)
		.forEach((raw, i) => {
			if (!raw.trim()) return;
			const line = i + 2;
			const [seriesId, filmId, ordinalText, orderKind, sourceUrl] = fields(raw);
			const ordinal = Number(ordinalText);
			const kind = orderKind === 'release' || orderKind === 'story' ? orderKind : null;
			let host = '';
			try {
				const url = new URL(sourceUrl);
				if (url.protocol === 'https:') host = url.hostname;
			} catch {
				// Invalid URLs are rejected below.
			}
			if (!QID.test(seriesId) || !QID.test(filmId))
				rejected.push({ line, why: 'series_id and film_id must be Wikidata ids' });
			else if (!Number.isInteger(ordinal) || ordinal < 1)
				rejected.push({ line, why: 'ordinal must be a positive integer' });
			else if (!kind) rejected.push({ line, why: 'order_kind must be release or story' });
			else if (!SOURCE_HOST.test(host))
				rejected.push({ line, why: 'source_url must be on an allowed cited host' });
			else rows.push({ seriesId, filmId, ordinal, orderKind: kind, sourceUrl });
		});
	return { rows, rejected };
}

/** Never verifies a partial franchise or an order with duplicate/gapped positions. */
export async function importSeriesOrders(
	db: Db,
	rows: SeriesOrderRow[]
): Promise<{ imported: number; skipped: { seriesId: string; why: string }[] }> {
	const grouped = Map.groupBy(rows, (row) => `${row.seriesId}|${row.orderKind}`);
	const skipped: { seriesId: string; why: string }[] = [];
	let imported = 0;
	for (const [key, group] of grouped) {
		if (!group) continue;
		const [seriesId, orderKind] = key.split('|') as [string, 'release' | 'story'];
		const films = new Set(group.map((row) => row.filmId));
		const ordinals = group.map((row) => row.ordinal).sort((a, b) => a - b);
		if (films.size !== group.length || ordinals.some((n, i) => n !== i + 1)) {
			skipped.push({
				seriesId,
				why: 'CSV group has duplicate films or gapped ordinals'
			});
			continue;
		}
		const input = sql.join(
			group.map(
				(row) =>
					sql`(${row.seriesId}::text, ${row.filmId}::text, ${row.ordinal}::int, ${row.sourceUrl}::text)`
			),
			sql`, `
		);
		const common = sql`input(series_id, film_id, ordinal, source_url) AS (VALUES ${input}),
			eligible AS (
				SELECT EXISTS (SELECT 1 FROM series WHERE id = ${seriesId})
					AND (SELECT count(*) FROM films f JOIN input i ON i.film_id = f.id) = ${group.length}
					AND (${orderKind} = 'release' OR (
						SELECT count(*) FROM series_members sm
						JOIN input i ON i.series_id = sm.series_id AND i.film_id = sm.film_id
					) = ${group.length})
					AND NOT EXISTS (
						SELECT 1 FROM series_members sm
						WHERE sm.series_id = ${seriesId}
						AND NOT EXISTS (SELECT 1 FROM input i WHERE i.film_id = sm.film_id)
					) AS ok
			)`;
		const query =
			orderKind === 'release'
				? sql`WITH ${common}
					INSERT INTO series_members (series_id, film_id, ordinal, verified, source_url)
					SELECT i.series_id, i.film_id, i.ordinal, true, i.source_url FROM input i CROSS JOIN eligible e WHERE e.ok
					ON CONFLICT (series_id, film_id) DO UPDATE SET ordinal = excluded.ordinal, verified = true, source_url = excluded.source_url
					RETURNING film_id`
				: sql`WITH ${common}
					UPDATE series_members sm SET story_ordinal = i.ordinal, story_source_url = i.source_url
					FROM input i CROSS JOIN eligible e
					WHERE e.ok AND sm.series_id = i.series_id AND sm.film_id = i.film_id
					RETURNING sm.film_id`;
		const result = (await db.execute(query)) as { rows: { film_id: string }[] };
		if (result.rows.length !== group.length) {
			skipped.push({ seriesId, why: 'series or film missing, or CSV and stored members disagree' });
			continue;
		}
		imported += result.rows.length;
	}
	return { imported, skipped };
}
