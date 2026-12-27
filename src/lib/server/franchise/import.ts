// Loads data/franchise/*.json (docs/FRANCHISE-DATA.md) into Postgres. Pure validation first, so a bad file changes nothing:
// every source, group and continuity id must resolve, a story position needs a source, and positions cannot repeat.
import { inArray, sql } from 'drizzle-orm';
import {
	franchiseContinuities,
	franchiseEntries,
	franchiseGroups,
	franchiseLinks,
	franchises,
	franchiseSources,
	films
} from '../db/schema';
import type { Db } from '../db/types';
import { norm } from '../ingest/match';

const TYPES = ['film', 'tv', 'special', 'short', 'upcoming'] as const;
const CONFIDENCE = ['official', 'reviewed', 'uncertain'] as const;
type EntryType = (typeof TYPES)[number];
type Confidence = (typeof CONFIDENCE)[number];

export interface FranchiseFile {
	slug: string;
	name: string;
	kind: string;
	wikidata: string | null;
	description: string;
	orderNote: string | null;
	sources: { id: string; url: string; publisher: string; title: string; accessed: string }[];
	groups: {
		key: string;
		name: string;
		kind: string;
		parent: string | null;
		source: string | null;
	}[];
	continuities: {
		key: string;
		name: string;
		explanation: string;
		source: string | null;
		canon: boolean;
	}[];
	entries: {
		title: string;
		year: number | null;
		type: EntryType;
		qid: string | null;
		releaseDate: string | null;
		group: string | null;
		continuity: string | null;
		releaseOrder: number | null;
		storyOrder: number | null;
		releaseSource: string | null;
		storySource: string | null;
		confidence: Confidence;
		note: string | null;
		/** Shows only: the seasons this entry stands for. Null is the whole show. */
		seasons: number[] | null;
		verifiedOn: string | null;
	}[];
	links: { child: string; note: string | null }[];
}

const isObj = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const int = (v: unknown) => (Number.isInteger(v) ? (v as number) : null);
const date = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const QID = /^Q\d+$/;
const SLUG = /^[a-z0-9][a-z0-9-]{0,60}$/;

/** Returns the cleaned file and every problem found. Problems that make a claim unsourced downgrade it instead of rejecting. */
export function validateFranchise(raw: unknown): {
	file: FranchiseFile | null;
	problems: string[];
} {
	const problems: string[] = [];
	if (!isObj(raw)) return { file: null, problems: ['file is not an object'] };
	const slug = str(raw.slug);
	const name = str(raw.name);
	const description = str(raw.description);
	if (!slug || !SLUG.test(slug)) problems.push('slug is missing or malformed');
	if (!name || !description || !str(raw.kind))
		problems.push('name, kind and description are required');
	if (problems.length) return { file: null, problems };
	const at = `[${slug}]`;

	const sources = (Array.isArray(raw.sources) ? raw.sources : []).flatMap((s) => {
		if (!isObj(s)) return [];
		const url = str(s.url);
		const id = str(s.id);
		if (!id || !url || !/^https:\/\//.test(url) || !date(s.accessed)) {
			problems.push(`${at} source ${String(s.id)} needs an id, an https url and an accessed date`);
			return [];
		}
		return [
			{
				id,
				url,
				publisher: str(s.publisher) ?? new URL(url).hostname,
				title: str(s.title) ?? url,
				accessed: s.accessed as string
			}
		];
	});
	const sourceIds = new Set(sources.map((s) => s.id));
	const ref = (v: unknown, what: string) => {
		const id = str(v);
		if (id && !sourceIds.has(id)) {
			problems.push(`${at} ${what} cites unknown source ${id}`);
			return null;
		}
		return id;
	};

	const groups = (Array.isArray(raw.groups) ? raw.groups : []).flatMap((g) =>
		isObj(g) && str(g.key) && str(g.name)
			? [
					{
						key: str(g.key)!,
						name: str(g.name)!,
						kind: str(g.kind) ?? 'group',
						parent: str(g.parent),
						source: ref(g.source, `group ${String(g.key)}`)
					}
				]
			: []
	);
	const groupKeys = new Set(groups.map((g) => g.key));
	for (const g of groups)
		if (g.parent && !groupKeys.has(g.parent)) {
			problems.push(`${at} group ${g.key} has unknown parent ${g.parent}`);
			g.parent = null;
		}
	const continuities = (Array.isArray(raw.continuities) ? raw.continuities : []).flatMap((c) =>
		isObj(c) && str(c.key) && str(c.name)
			? [
					{
						key: str(c.key)!,
						name: str(c.name)!,
						explanation: str(c.explanation) ?? '',
						source: ref(c.source, `continuity ${String(c.key)}`),
						canon: c.canon !== false
					}
				]
			: []
	);
	const contKeys = new Set(continuities.map((c) => c.key));

	const seenStory = new Set<string>();
	const seenSeason = new Set<string>();
	const entries = (Array.isArray(raw.entries) ? raw.entries : []).flatMap((e, i) => {
		if (!isObj(e) || !str(e.title)) {
			problems.push(`${at} entry ${i} has no title`);
			return [];
		}
		const title = str(e.title)!;
		const type = TYPES.find((t) => t === e.type);
		if (!type) {
			problems.push(`${at} "${title}" has unknown type ${String(e.type)}`);
			return [];
		}
		const qid = str(e.qid);
		if (qid && !QID.test(qid)) problems.push(`${at} "${title}" has a malformed qid`);
		const group = str(e.group);
		const continuity = str(e.continuity);
		if (group && !groupKeys.has(group))
			problems.push(`${at} "${title}" has unknown group ${group}`);
		if (continuity && !contKeys.has(continuity))
			problems.push(`${at} "${title}" has unknown continuity ${continuity}`);
		// The same show may stand in several places, but no season in two: its watched total would count twice.
		let seasons: number[] | null = null;
		if (e.seasons != null) {
			const list = Array.isArray(e.seasons) ? e.seasons.map(int) : [];
			const clash = list.some((n) => seenSeason.has(`${qid}|${n}`));
			if (type !== 'tv' || !qid || !list.length || clash || list.some((n) => n === null || n < 1))
				problems.push(`${at} "${title}" has seasons that are malformed or placed twice; dropped`);
			else {
				seasons = list as number[];
				for (const n of seasons) seenSeason.add(`${qid}|${n}`);
			}
		}
		const releaseDate = date(e.releaseDate);
		const year = int(e.year);
		if (releaseDate && year !== null && Number(releaseDate.slice(0, 4)) !== year)
			problems.push(`${at} "${title}" year ${year} does not match release date ${releaseDate}`);
		let confidence: Confidence = CONFIDENCE.find((c) => c === e.confidence) ?? 'uncertain';
		const releaseSource = ref(e.releaseSource, `"${title}" release order`);
		let storySource = ref(e.storySource, `"${title}" story order`);
		let storyOrder = int(e.storyOrder);
		// No source, no claim: a story position without a source is dropped and the entry marked uncertain.
		if (storyOrder !== null && !storySource) {
			problems.push(`${at} "${title}" has a story order without a source; dropped`);
			storyOrder = null;
			confidence = 'uncertain';
		}
		if (storyOrder !== null) {
			const k = `${continuity ?? ''}|${storyOrder}`;
			if (seenStory.has(k)) {
				problems.push(
					`${at} "${title}" repeats story order ${storyOrder} in ${continuity ?? 'default'}`
				);
				storyOrder = null;
				storySource = null;
				confidence = 'uncertain';
			} else seenStory.add(k);
		}
		return [
			{
				title,
				year,
				type,
				qid: qid && QID.test(qid) ? qid : null,
				releaseDate,
				group: group && groupKeys.has(group) ? group : null,
				continuity: continuity && contKeys.has(continuity) ? continuity : null,
				releaseOrder: int(e.releaseOrder),
				storyOrder,
				releaseSource,
				storySource,
				confidence,
				note: str(e.note),
				seasons,
				verifiedOn: date(e.verifiedOn)
			}
		];
	});
	const links = (Array.isArray(raw.links) ? raw.links : []).flatMap((l) =>
		isObj(l) && str(l.child) && SLUG.test(str(l.child)!)
			? [{ child: str(l.child)!, note: str(l.note) }]
			: []
	);
	return {
		file: {
			slug: slug!,
			name: name!,
			kind: str(raw.kind)!,
			wikidata: str(raw.wikidata),
			description: description!,
			orderNote: str(raw.orderNote),
			sources,
			groups,
			continuities,
			entries,
			links
		},
		problems
	};
}

export interface LoadReport {
	slug: string;
	entries: number;
	matchedFilms: number;
	unmatchedFilms: string[];
	matchedShows: number;
	unmatchedShows: string[];
}

/** Replaces one franchise's rows with the file's. Idempotent; a rerun after an interruption repairs it. */
export async function loadFranchise(db: Db, f: FranchiseFile): Promise<LoadReport> {
	// Resolve catalog titles by qid and kind. A film without one: by exact normalised title and year. A show never is: an
	// entry for a later season carries that season's date, not the show's.
	const qids = f.entries.flatMap((e) => (e.qid ? [e.qid] : []));
	const byQid = new Map(
		qids.length
			? (
					await db
						.select({ id: films.id, kind: films.kind })
						.from(films)
						.where(inArray(films.id, qids))
				).map((r) => [r.id, r.kind])
			: []
	);
	const filmId = new Map<number, string>();
	for (const [i, e] of f.entries.entries()) {
		if (e.type !== 'film' && e.type !== 'tv') continue;
		if (e.qid && byQid.get(e.qid) === (e.type === 'tv' ? 'show' : 'film')) {
			filmId.set(i, e.qid);
			continue;
		}
		if (e.type === 'tv' || e.qid || e.year === null) continue;
		const hit = (await db.execute(
			sql`select id from films where title_keys && array[${norm(e.title)}]::text[] and kind = 'film' and year = ${e.year} and tier <> 'C' limit 2`
		)) as { rows: { id: string }[] };
		if (hit.rows.length === 1) filmId.set(i, hit.rows[0].id);
	}
	const verified =
		f.entries
			.map((e) => e.verifiedOn)
			.filter(Boolean)
			.sort()
			.at(-1) ?? null;
	await db
		.insert(franchises)
		.values({
			slug: f.slug,
			name: f.name,
			kind: f.kind,
			wikidata: f.wikidata,
			description: f.description,
			orderNote: f.orderNote,
			verifiedOn: verified
		})
		.onConflictDoUpdate({
			target: franchises.slug,
			set: {
				name: f.name,
				kind: f.kind,
				wikidata: f.wikidata,
				description: f.description,
				orderNote: f.orderNote,
				verifiedOn: verified,
				updatedAt: new Date()
			}
		});
	for (const t of [franchiseSources, franchiseGroups, franchiseContinuities, franchiseEntries])
		await db.delete(t).where(sql`${t.franchiseSlug} = ${f.slug}`);
	if (f.sources.length)
		await db
			.insert(franchiseSources)
			.values(f.sources.map((s) => ({ franchiseSlug: f.slug, ...s })));
	if (f.groups.length)
		await db
			.insert(franchiseGroups)
			.values(f.groups.map((g, position) => ({ franchiseSlug: f.slug, ...g, position })));
	if (f.continuities.length)
		await db
			.insert(franchiseContinuities)
			.values(f.continuities.map((c, position) => ({ franchiseSlug: f.slug, ...c, position })));
	if (f.entries.length)
		await db.insert(franchiseEntries).values(
			f.entries.map((e, position) => ({
				franchiseSlug: f.slug,
				position,
				title: e.title,
				year: e.year,
				type: e.type,
				qid: e.qid,
				filmId: filmId.get(position) ?? null,
				releaseDate: e.releaseDate,
				grp: e.group,
				continuity: e.continuity,
				releaseOrder: e.releaseOrder,
				storyOrder: e.storyOrder,
				releaseSource: e.releaseSource,
				storySource: e.storySource,
				confidence: e.confidence,
				note: e.note,
				seasons: e.seasons,
				verifiedOn: e.verifiedOn
			}))
		);
	const linked = (type: EntryType, held: boolean) =>
		f.entries.filter((e, i) => e.type === type && filmId.has(i) === held);
	const label = (e: FranchiseFile['entries'][number]) => `${e.title} (${e.year ?? '?'})`;
	return {
		slug: f.slug,
		entries: f.entries.length,
		matchedFilms: linked('film', true).length,
		unmatchedFilms: linked('film', false).map(label),
		matchedShows: linked('tv', true).length,
		unmatchedShows: linked('tv', false).map(label)
	};
}

/** Child links are written after every file is loaded, so a link to a file that failed validation is skipped. */
export async function loadLinks(db: Db, parent: string, links: FranchiseFile['links']) {
	const have = new Set((await db.select({ s: franchises.slug }).from(franchises)).map((r) => r.s));
	await db.delete(franchiseLinks).where(sql`${franchiseLinks.parentSlug} = ${parent}`);
	const ok = links.filter((l) => have.has(l.child) && l.child !== parent);
	if (ok.length)
		await db
			.insert(franchiseLinks)
			.values(ok.map((l) => ({ parentSlug: parent, childSlug: l.child, note: l.note })));
}
