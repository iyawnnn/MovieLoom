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
import {
	backdropKey,
	posterKey,
	summaryCols,
	toSummary,
	visible,
	type CatalogOptions
} from '../catalog/common';
import { imageUrl } from '../catalog/images';

export interface FranchiseCard {
	slug: string;
	name: string;
	kind: string;
	description: string;
	entries: number;
	films: number;
	verifiedOn: string | null;
	/** Backdrop of the first member film that has one, for the banner. Null: the card draws its own background. */
	backdropUrl: string | null;
	/** Posters of the first few member films that have one (release order of the data file). */
	posters: { title: string; year: number | null; posterUrl: string }[];
}

const POSTERS_SHOWN = 4;

/** Artwork for every franchise in one query: member films in file order, never tier C and never Mature (the index is shared, so it cannot know the viewer's setting). Data only, nothing named here. */
async function franchiseArt(db: Db) {
	const rows = await db
		.select({
			slug: franchiseEntries.franchiseSlug,
			id: films.id,
			title: films.titleOriginal,
			year: films.year,
			poster: posterKey,
			backdrop: backdropKey
		})
		.from(franchiseEntries)
		.innerJoin(films, eq(films.id, franchiseEntries.filmId))
		.where(visible({ includeMature: false }, { allowB: true }))
		.orderBy(asc(franchiseEntries.franchiseSlug), asc(franchiseEntries.position));
	const art = new Map<string, Pick<FranchiseCard, 'backdropUrl' | 'posters'>>();
	for (const r of rows) {
		const a = art.get(r.slug) ?? { backdropUrl: null, posters: [] };
		art.set(r.slug, a);
		a.backdropUrl ??= imageUrl(r.id, 'backdrop', r.backdrop);
		const posterUrl = imageUrl(r.id, 'poster', r.poster);
		if (posterUrl && a.posters.length < POSTERS_SHOWN)
			a.posters.push({ title: r.title, year: r.year, posterUrl });
	}
	return art;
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
	// Artwork is a nicety: a failed lookup leaves the cards on their drawn backgrounds.
	const art: Awaited<ReturnType<typeof franchiseArt>> = await franchiseArt(db).catch(
		() => new Map()
	);
	return rows.map((r): FranchiseCard => ({
		...r,
		backdropUrl: null,
		posters: [],
		...art.get(r.slug)
	}));
}

export interface FranchiseHit {
	slug: string;
	name: string;
	kind: string;
	films: number;
	/** Wikidata id of the same franchise, when known: lets a search drop the series of the same id. */
	wikidata: string | null;
}

/** Collections whose name contains the typed text (every word of it, any order). Names only: no artwork, cheap enough for suggestions. */
export async function findFranchises(db: Db, query: string, limit = 3): Promise<FranchiseHit[]> {
	const words = query
		.toLowerCase()
		.split(/\s+/)
		.filter((w) => w.length >= 2)
		.slice(0, 4);
	if (!words.length) return [];
	const like = (w: string) =>
		sql`lower(${franchises.name}) like ${'%' + w.replace(/[\\%_]/g, '\\$&') + '%'}`;
	return db
		.select({
			slug: franchises.slug,
			name: franchises.name,
			kind: franchises.kind,
			wikidata: franchises.wikidata,
			films: sql<number>`(select count(*)::int from franchise_entries e where e.franchise_slug = ${franchises.slug} and e.type = 'film')`
		})
		.from(franchises)
		.where(and(...words.map(like)))
		.orderBy(asc(franchises.name))
		.limit(limit);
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
	// A Mature film is listed by name (the viewer asked for this collection) but its artwork stays out unless the viewer
	// opted in: the page is cached for everyone who has not.
	const bare = <T extends { mature: boolean }>(film: T): T =>
		film.mature && !_o.includeMature ? { ...film, posterUrl: null, backdropUrl: null } : film;
	const shown = new Map(
		ids.length
			? (
					await db
						.select(summaryCols)
						.from(films)
						.where(and(inArray(films.id, ids), visible(o, { allowB: true })))
				).map((r) => [r.id, bare(toSummary(r))] as const)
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
