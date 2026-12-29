// Films known for a plot twist, from data/twists.csv: each row names the Wikipedia revision that says so. The list only
// says that a film has a twist, never what it is.
import { sql } from 'drizzle-orm';
import type { Db } from '../db/types';

export const TWIST_LIST = 'plot_twist';
export type TwistRow = { id: string; sourceUrl: string };

// The id comes first and the source last, so commas in a quoted title between them do not matter.
const ROW = /^([QT]\d+),.*,(https:\/\/en\.wikipedia\.org\/w\/index\.php\?title=[^,]+&oldid=\d+)$/;

export function parseTwistsCsv(text: string): { rows: TwistRow[]; rejected: { line: number }[] } {
	const rows: TwistRow[] = [];
	const rejected: { line: number }[] = [];
	text
		.split(/\r?\n/)
		.slice(1)
		.forEach((raw, i) => {
			if (!raw.trim()) return;
			const m = ROW.exec(raw);
			if (m) rows.push({ id: m[1], sourceUrl: m[2] });
			else rejected.push({ line: i + 2 });
		});
	return { rows, rejected };
}

/** Makes the stored list match the file, in one statement (neon-http has no transactions). Films not held are skipped. */
export async function importTwists(db: Db, rows: TwistRow[]): Promise<{ listed: number }> {
	if (!rows.length) return { listed: 0 };
	const ids = sql.join(
		rows.map((r, i) => sql`(${r.id}, ${i}::int)`),
		sql`, `
	);
	const res = await db.execute(sql`
		with wanted (id, n) as (values ${ids}),
		held as (select w.id, w.n from wanted w join films f on f.id = w.id),
		gone as (delete from discover_list where list = ${TWIST_LIST} and film_id not in (select id from held))
		insert into discover_list (list, film_id, rank) select ${TWIST_LIST}, id, n from held
		on conflict (list, film_id) do update set rank = excluded.rank
		returning film_id`);
	return { listed: (res as { rows: unknown[] }).rows.length };
}
