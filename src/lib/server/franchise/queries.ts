// Franchise pages and companion lookups. Everything comes from the franchise tables (loaded from data/franchise/*.json),
// joined to catalog films; the visitor's content setting decides whether a film is shown or only holds its place.
import { and, asc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import type { Confidence, EntryType, TimelineEntry } from '../../franchise';
import {
	films,
	franchiseContinuities,
	franchiseEntries,
	franchiseGroups,
	franchiseLinks,
	franchises,
	franchiseSources,
	series,
	seriesMembers,
	watchEvents
} from '../db/schema';
import type { Db } from '../db/types';
import {
	backdropKey,
	displayTitle,
	posterKey,
	summaryCols,
	toSummary,
	visible,
	type CatalogOptions
} from '../catalog/common';
import { imageUrl } from '../catalog/images';
import { ratingVotesCol } from '../catalog/quality';
import { ALIASES, FEATURED_SERIES, franchiseTitle, LEAD_FILM } from './featured';

export interface FranchiseCard {
	slug: string;
	name: string;
	kind: string;
	description: string;
	entries: number;
	films: number;
	/** TV shows, each counted once however many places its seasons have. */
	shows: number;
	verifiedOn: string | null;
	/** Where the card links when it is not a franchise page (a Wikidata series). */
	href?: string;
	/** The collection's own backdrop, or its best-known film's. Null: the card draws its own background. */
	backdropUrl: string | null;
	/** The collection's own poster, or its best-known film's. */
	posterUrl: string | null;
	/** Films the viewer has watched of those they can watch; null when signed out. */
	progress: { watched: number; total: number } | null;
	/** Posters of the best-known member films that have one. */
	posters: { title: string; year: number | null; posterUrl: string }[];
}

const POSTERS_SHOWN = 4;

/** Artwork for every franchise in one query: best-known member films first, never tier C and never Mature (the index is shared, so it cannot know the viewer's setting). Data only, nothing named here. */
async function franchiseArt(db: Db) {
	const rows = await db
		.select({
			slug: franchiseEntries.franchiseSlug,
			id: films.id,
			title: displayTitle,
			year: films.year,
			poster: posterKey,
			backdrop: backdropKey
		})
		.from(franchiseEntries)
		.innerJoin(films, eq(films.id, franchiseEntries.filmId))
		.where(visible({ kind: 'all' }, { allowB: true }))
		.orderBy(
			asc(franchiseEntries.franchiseSlug),
			// A show stands for a franchise only where there is no film to.
			asc(films.kind),
			sql`coalesce(${ratingVotesCol}, 0) desc`,
			asc(franchiseEntries.position)
		);
	// Films that carry the heading's name stand for it before a spin-off that more people have seen.
	const named = (r: { slug: string; title: string }) =>
		r.title.toLowerCase().includes(franchiseTitle({ slug: r.slug, name: '' }).toLowerCase());
	rows.sort((a, b) => Number(named(b)) - Number(named(a)));
	const art = new Map<string, Pick<FranchiseCard, 'backdropUrl' | 'posters'>>();
	for (const r of rows) {
		const a = art.get(r.slug) ?? { backdropUrl: null, posters: [] };
		art.set(r.slug, a);
		const backdropUrl = imageUrl(r.id, 'backdrop', r.backdrop);
		if (r.id === LEAD_FILM[r.slug]) a.backdropUrl = backdropUrl ?? a.backdropUrl;
		else a.backdropUrl ??= backdropUrl;
		const posterUrl = imageUrl(r.id, 'poster', r.poster);
		if (posterUrl && a.posters.length < POSTERS_SHOWN)
			a.posters.push({ title: r.title, year: r.year, posterUrl });
	}
	return art;
}

const showCount = sql<number>`(select count(distinct coalesce(e.qid, e.title))::int from franchise_entries e where e.franchise_slug = ${franchises.slug} and e.type = 'tv')`;

export async function listFranchises(db: Db): Promise<FranchiseCard[]> {
	const rows = await db
		.select({
			slug: franchises.slug,
			name: franchises.name,
			kind: franchises.kind,
			description: franchises.description,
			verifiedOn: franchises.verifiedOn,
			entries: sql<number>`(select count(*)::int from franchise_entries e where e.franchise_slug = ${franchises.slug})`,
			films: sql<number>`(select count(*)::int from franchise_entries e where e.franchise_slug = ${franchises.slug} and e.type = 'film')`,
			shows: showCount
		})
		.from(franchises)
		.orderBy(asc(franchises.name));
	// Artwork is a nicety: a failed lookup leaves the cards on their drawn backgrounds.
	const art: Awaited<ReturnType<typeof franchiseArt>> = await franchiseArt(db).catch(
		() => new Map()
	);
	return rows.map((r): FranchiseCard => {
		const { backdropUrl = null, posters = [] } = art.get(r.slug) ?? {};
		return {
			...r,
			backdropUrl,
			posters,
			posterUrl: posters[0]?.posterUrl ?? null,
			progress: null
		};
	});
}

/** Wikidata series with no franchise file of their own, as cards: members and order from Wikidata, art from the first members that have any. */
export async function featuredSeries(db: Db): Promise<FranchiseCard[]> {
	const claimed = await db
		.select({ w: franchises.wikidata })
		.from(franchises)
		.where(isNotNull(franchises.wikidata));
	const ids = FEATURED_SERIES.filter((id) => !claimed.some((c) => c.w === id));
	if (!ids.length) return [];
	const rows = await db
		.select({
			sid: series.id,
			name: series.name,
			id: films.id,
			title: displayTitle,
			year: films.year,
			poster: posterKey,
			backdrop: backdropKey
		})
		.from(series)
		.innerJoin(seriesMembers, eq(seriesMembers.seriesId, series.id))
		.innerJoin(films, eq(films.id, seriesMembers.filmId))
		.where(and(inArray(series.id, ids), visible({}, { allowB: true })))
		.orderBy(
			asc(series.id),
			sql`${seriesMembers.ordinal} nulls last`,
			asc(films.year),
			asc(films.id)
		);
	const cards = new Map<string, FranchiseCard>();
	for (const r of rows) {
		const c = cards.get(r.sid) ?? {
			slug: r.sid,
			name: r.name,
			kind: 'series',
			description: 'Films in the series, in release order.',
			entries: 0,
			films: 0,
			shows: 0,
			verifiedOn: null,
			href: `/series/${r.sid}`,
			backdropUrl: null,
			posterUrl: null,
			progress: null,
			posters: []
		};
		cards.set(r.sid, c);
		c.films++;
		c.entries++;
		c.backdropUrl ??= imageUrl(r.id, 'backdrop', r.backdrop);
		const posterUrl = imageUrl(r.id, 'poster', r.poster);
		c.posterUrl ??= posterUrl;
		if (posterUrl && c.posters.length < POSTERS_SHOWN)
			c.posters.push({ title: r.title, year: r.year, posterUrl });
	}
	// A series of one or two films is not a franchise worth promoting.
	return ids.map((id) => cards.get(id)).filter((c): c is FranchiseCard => !!c && c.films >= 3);
}

export interface FranchiseHit {
	slug: string;
	name: string;
	kind: string;
	films: number;
	shows: number;
	/** Wikidata id of the same franchise, when known: lets a search drop the series of the same id. */
	wikidata: string | null;
}

/** Collections whose stored name, heading or aliases contain the typed text (every word of it, any order). Names only: no artwork, cheap enough for suggestions. */
export async function findFranchises(db: Db, query: string, limit = 3): Promise<FranchiseHit[]> {
	const words = query
		.toLowerCase()
		.split(/\s+/)
		.filter((w) => w.length >= 2)
		.slice(0, 4);
	if (!words.length) return [];
	const known = await db.select({ slug: franchises.slug, name: franchises.name }).from(franchises);
	const hits = known
		.filter((f) => {
			const text = [f.name, franchiseTitle(f), ...(ALIASES[f.slug] ?? [])].join(' ').toLowerCase();
			return words.every((w) => text.includes(w));
		})
		.map((f) => f.slug);
	if (!hits.length) return [];
	return db
		.select({
			slug: franchises.slug,
			name: franchises.name,
			kind: franchises.kind,
			wikidata: franchises.wikidata,
			films: sql<number>`(select count(*)::int from franchise_entries e where e.franchise_slug = ${franchises.slug} and e.type = 'film')`,
			shows: showCount
		})
		.from(franchises)
		.where(inArray(franchises.slug, hits))
		.orderBy(asc(franchises.name))
		.limit(limit);
}

export interface FranchiseDetail {
	slug: string;
	name: string;
	kind: string;
	description: string;
	/** The collection's own artwork; null for a sourced file, which is shown with its films'. */
	backdropUrl: string | null;
	posterUrl: string | null;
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
						.where(
							and(inArray(films.id, ids), visible({ kind: 'all' }, { allowB: true, named: true }))
						)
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
		backdropUrl: null,
		posterUrl: null,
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
					seasons: e.seasons,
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
