// Franchise pages and companion lookups. Everything comes from the franchise tables (loaded from data/franchise/*.json),
// joined to catalog films; the visitor's content setting decides whether a film is shown or only holds its place.
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { Confidence, EntryType, TimelineEntry } from '../../franchise';
import {
	films,
	franchiseContinuities,
	franchiseEntries,
	franchiseGroups,
	franchiseLinks,
	franchises,
	franchiseSources,
	watchEvents
} from '../db/schema';
import type { Db } from '../db/types';
import { summaryCols, toSummary, visible, type CatalogOptions } from '../catalog/common';

export interface FranchiseCard {
	slug: string;
	name: string;
	kind: string;
	description: string;
	entries: number;
	films: number;
	verifiedOn: string | null;
}

export async function listFranchises(db: Db): Promise<FranchiseCard[]> {
	const rows = await db
		.select({
			slug: franchises.slug,
			name: franchises.name,
			kind: franchises.kind,
			description: franchises.description,
			verifiedOn: franchises.verifiedOn,
			entries: sql<number>`(select count(*)::int from franchise_entries e where e.franchise_slug = ${franchises.slug})`,
			films: sql<number>`(select count(*)::int from franchise_entries e where e.franchise_slug = ${franchises.slug} and e.type = 'film')`
		})
		.from(franchises)
		.orderBy(asc(franchises.name));
	return rows;
}

export interface FranchiseDetail {
	slug: string;
	name: string;
	kind: string;
	description: string;
	orderNote: string | null;
	verifiedOn: string | null;
	sources: { id: string; url: string; publisher: string; title: string; accessed: string }[];
	groups: { key: string; name: string; kind: string; parent: string | null }[];
	continuities: {
		key: string;
		name: string;
		explanation: string;
		canon: boolean;
		source: string | null;
	}[];
	entries: TimelineEntry[];
	related: { slug: string; name: string; note: string | null; direction: 'part' | 'parent' }[];
	/** True when the viewer's watched log was read (signed in), so progress and "next up" are meaningful. */
	personal: boolean;
}

/**
 * `userId` makes the result personal: watched flags on catalog films. Without it every `watched` is null.
 * A viewer who opens a franchise has named it, as in search: Mature films are listed (the page badges them) and only
 * films the catalog never shows (tier C) are left out entirely.
 */
export async function getFranchise(
	db: Db,
	slug: string,
	_o: CatalogOptions,
	userId?: string
): Promise<FranchiseDetail | null> {
	const o = { includeMature: true };
	const [f] = await db.select().from(franchises).where(eq(franchises.slug, slug));
	if (!f) return null;
	const [sources, groups, continuities, entries, kids, parents] = await Promise.all([
		db.select().from(franchiseSources).where(eq(franchiseSources.franchiseSlug, slug)),
		db
			.select()
			.from(franchiseGroups)
			.where(eq(franchiseGroups.franchiseSlug, slug))
			.orderBy(asc(franchiseGroups.position)),
		db
			.select()
			.from(franchiseContinuities)
			.where(eq(franchiseContinuities.franchiseSlug, slug))
			.orderBy(asc(franchiseContinuities.position)),
		db
			.select()
			.from(franchiseEntries)
			.where(eq(franchiseEntries.franchiseSlug, slug))
			.orderBy(asc(franchiseEntries.position)),
		db
			.select({ slug: franchises.slug, name: franchises.name, note: franchiseLinks.note })
			.from(franchiseLinks)
			.innerJoin(franchises, eq(franchises.slug, franchiseLinks.childSlug))
			.where(eq(franchiseLinks.parentSlug, slug)),
		db
			.select({ slug: franchises.slug, name: franchises.name, note: franchiseLinks.note })
			.from(franchiseLinks)
			.innerJoin(franchises, eq(franchises.slug, franchiseLinks.parentSlug))
			.where(eq(franchiseLinks.childSlug, slug))
	]);
	const ids = entries.flatMap((e) => (e.filmId ? [e.filmId] : []));
	const shown = new Map(
		ids.length
			? (
					await db
						.select(summaryCols)
						.from(films)
						.where(and(inArray(films.id, ids), visible(o, { allowB: true })))
				).map((r) => [r.id, toSummary(r)] as const)
			: []
	);
	const seen = new Set(
		userId && ids.length
			? (
					await db
						.selectDistinct({ filmId: watchEvents.filmId })
						.from(watchEvents)
						.where(and(eq(watchEvents.userId, userId), inArray(watchEvents.filmId, ids)))
				).map((r) => r.filmId)
			: []
	);
	return {
		slug: f.slug,
		name: f.name,
		kind: f.kind,
		description: f.description,
		orderNote: f.orderNote,
		verifiedOn: f.verifiedOn,
		sources: sources
			.map((s) => ({
				id: s.id,
				url: s.url,
				publisher: s.publisher,
				title: s.title,
				accessed: s.accessed
			}))
			.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true })),
		groups: groups.map(({ key, name, kind, parent }) => ({ key, name, kind, parent })),
		continuities: continuities.map(({ key, name, explanation, canon, source }) => ({
			key,
			name,
			explanation,
			canon,
			source
		})),
		entries: entries.flatMap((e) => {
			const film = e.filmId ? (shown.get(e.filmId) ?? null) : null;
			if (e.filmId && !film) return [];
			return [
				{
					position: e.position,
					title: e.title,
					year: e.year,
					type: e.type as EntryType,
					releaseDate: e.releaseDate,
					group: e.grp,
					continuity: e.continuity,
					releaseOrder: e.releaseOrder,
					storyOrder: e.storyOrder,
					releaseSource: e.releaseSource,
					storySource: e.storySource,
					confidence: e.confidence as Confidence,
					note: e.note,
					verifiedOn: e.verifiedOn,
					film,
					watched: userId && e.filmId && film ? seen.has(e.filmId) : null
				}
			];
		}),
		related: [
			...kids.map((k) => ({ ...k, direction: 'part' as const })),
			...parents.map((k) => ({ ...k, direction: 'parent' as const }))
		],
		personal: !!userId
	};
}
