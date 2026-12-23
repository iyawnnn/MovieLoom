// Channel allowlist import (CP-05). Data lives in data/channels.csv, never in code. Only class `official` counts.
import { sql } from 'drizzle-orm';
import * as s from '../db/schema';
import type { Db } from '../db/types';

export type ChannelRow = {
	channelId: string;
	name: string;
	kind: string;
	class: 'official' | 'unverified' | 'not_official';
	evidence: string;
};

const CLASSES = new Set(['official', 'unverified', 'not_official']);
const field = (line: string) =>
	[...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)]
		.slice(0, 5)
		.map((m) => m[1].replace(/^"|"$/g, '').replaceAll('""', '"').trim());

export function parseChannelsCsv(text: string) {
	const rows: ChannelRow[] = [];
	const rejected: { line: number; why: string }[] = [];
	text
		.split(/\r?\n/)
		.slice(1)
		.forEach((raw, i) => {
			if (!raw.trim()) return;
			const [channelId, name, kind, cls, evidence] = field(raw);
			const why = !/^UC[\w-]{22}$/.test(channelId)
				? 'bad channel id'
				: !name
					? 'missing name'
					: !CLASSES.has(cls)
						? 'bad class'
						: '';
			if (why) rejected.push({ line: i + 2, why });
			else rows.push({ channelId, name, kind, class: cls as ChannelRow['class'], evidence });
		});
	return { rows, rejected };
}

export async function importChannels(db: Db, rows: ChannelRow[]) {
	if (!rows.length) return;
	await db
		.insert(s.channels)
		.values(rows)
		.onConflictDoUpdate({
			target: s.channels.channelId,
			set: {
				name: sql`excluded."name"`,
				kind: sql`excluded."kind"`,
				class: sql`excluded."class"`,
				evidence: sql`excluded."evidence"`
			}
		});
}
