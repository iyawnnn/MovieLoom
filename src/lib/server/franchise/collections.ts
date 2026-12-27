// The collections hub: sourced franchise files (data/franchise) and TMDB's movie collections (enrich/collections-run.ts) as
// one ranked list. A file wins wherever both cover the same films, so its continuities and orders are never merged away; a
// smaller collection inside a universe becomes a part of it. Identity is the file's slug or TMDB's collection id.
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { TimelineEntry } from '../../franchise';
import type { MediaScope } from '../../types';
import { summaryCols, toSummary, visible } from '../catalog/common';
import { imageUrl } from '../catalog/images';
import { filmsByIds } from '../catalog/by-ids';
import {
	collectionMembers,
	collections,
	films,
	franchiseEntries,
	franchiseLinks,
	watchEvents
} from '../db/schema';
import type { Db } from '../db/types';
import { norm } from '../ingest/match';
import { tmdbEnabled } from '../providers';
import {
	ALIASES,
	FEATURED_FRANCHISES,
	franchiseAbout,
	franchiseTitle,
	PROMINENT
} from './featured';
import {
	featuredSeries,
	listFranchises,
	type FranchiseCard,
	type FranchiseDetail,
	type FranchiseHit
} from './queries';

const IMG = 'https://image.tmdb.org/t/p';
const art = (size: string, path: string | null) =>
	path ? imageUrl('', 'poster', `${IMG}/${size}${path}`) : null;

/** "John Wick Collection" reads as "John Wick". */
export const collectionName = (raw: string) => raw.replace(/\s*\(?\bCollection\)?\s*$/i, '') || raw;
/** Readable, but only the id at the end counts: a renamed collection keeps working under its old address. */
export const collectionSlug = (id: number, raw: string) =>
	`${norm(collectionName(raw)).replace(/ /g, '-').slice(0, 60) || 'collection'}-${id}`;
export const collectionId = (slug: string) => {
	const id = Number(/-(\d{1,9})$/.exec(slug)?.[1]);
	return id > 0 ? id : null;
};

type Sets = Map<string, Set<string>>;
/** The smallest file that holds every one of these films, and whether it is the same thing rather than a part of it. */
export function coveredBy(ids: string[], files: Sets): { slug: string; same: boolean } | null {
	let best: { slug: string; size: number } | null = null;
	for (const [slug, set] of files)
		if (ids.every((id) => set.has(id)) && (!best || set.size < best.size))
			best = { slug, size: set.size };
	return best && { slug: best.slug, same: ids.length * 2 >= best.size };
}

interface HubEntry {
	card: FranchiseCard;
	score: number;
	inside: ReturnType<typeof coveredBy>;
	/** What a search matches: the heading, the full name, the slug and any aliases. */
	text: string;
}
export interface Hub {
	/** The large cards, in their featured order. */
	prominent: FranchiseCard[];
	/** Everything else worth showing first to last, most widely seen first. */
	ranked: FranchiseCard[];
	/** Every collection by slug, the ones inside a universe included. */
	all: Map<string, HubEntry>;
}

/** `userId` adds the viewer's progress. The rules of a shared page hold: Mature films nothing vouches for are not counted or shown. */
export async function loadHub(db: Db, userId?: string): Promise<Hub> {
	const on = tmdbEnabled();
	const out = sql`(films.release_date is null or films.release_date <= current_date)`;
	const seen = (id: string) =>
		sql`exists (select 1 from watch_events w where w.film_id = films.id and w.user_id = ${id})`;
	const [files, rows, held] = await Promise.all([
		listFranchises(db),
		db.execute(sql`
			select m.src, m.key, coalesce(array_agg(films.id) filter (where films.kind = 'film'), '{}') as ids,
				count(*) filter (where ${out} and films.kind = 'film')::int as films,
				count(*) filter (where ${out} and films.kind = 'show')::int as shows,
				${on ? sql`coalesce(sum(t.vote_count), 0)::float` : sql`0::float`} as votes,
				${on ? sql`coalesce(max(t.popularity), 0)::float` : sql`0::float`} as popularity,
				${
					userId
						? sql`count(*) filter (where films.kind = 'film' and ${seen(userId)})::int`
						: sql`0`
				} as watched,
				${
					userId
						? sql`count(*) filter (where films.kind = 'show' and ${seen(userId)})::int`
						: sql`0`
				} as watched_shows
			from (
				select 'file' as src, e.franchise_slug as key, e.film_id as id from franchise_entries e
				where e.film_id is not null and e.type in ('film', 'tv')
				union
				select 'tmdb', c.collection_id::text, f.id from collection_members c join films f on f.tmdb_id = c.tmdb_id where ${on}
			) m
			join films on films.id = m.id left join film_tmdb t on t.film_id = films.id
			where ${visible({ kind: 'all' }, { allowB: true })}
			group by 1, 2`) as unknown as Promise<{
			rows: {
				src: 'file' | 'tmdb';
				key: string;
				ids: string[];
				films: number;
				shows: number;
				votes: number;
				popularity: number;
				watched: number;
				watched_shows: number;
			}[];
		}>,
		on ? db.select().from(collections) : []
	]);
	const byKey = new Map(rows.rows.map((r) => [`${r.src}:${r.key}`, r]));
	const sets: Sets = new Map(
		rows.rows.filter((r) => r.src === 'file').map((r) => [r.key, new Set(r.ids)])
	);
	// Mostly how many people have rated the films, a little of what is talked about now.
	const score = (r?: { votes: number; popularity: number }) =>
		r ? Math.log1p(r.votes) + 0.35 * Math.log1p(r.popularity) : 0;
	// The same titles the franchise's page opens with (viewsOf): its films, or everything where there is one film at most.
	const progress = (r?: {
		watched: number;
		films: number;
		shows: number;
		watched_shows: number;
	}) => {
		if (!userId || !r) return null;
		const [watched, total] =
			r.films > 1 ? [r.watched, r.films] : [r.watched + r.watched_shows, r.films + r.shows];
		return total ? { watched: Math.min(watched, total), total } : null;
	};

	const all: Hub['all'] = new Map();
	for (const f of files) {
		const r = byKey.get(`file:${f.slug}`);
		all.set(f.slug, {
			card: {
				...f,
				name: franchiseTitle(f),
				description: franchiseAbout(f),
				progress: progress(r)
			},
			score: score(r),
			inside: null,
			text: ` ${norm([franchiseTitle(f), f.name, f.slug.replace(/-/g, ' '), ...(ALIASES[f.slug] ?? [])].join(' '))}`
		});
	}
	for (const c of held) {
		const r = byKey.get(`tmdb:${c.id}`);
		// One film is not a collection, and a name nobody can read in English is not a heading.
		if (!r || r.ids.length < 2 || !/[a-z]/i.test(collectionName(c.name))) continue;
		const slug = collectionSlug(c.id, c.name);
		all.set(slug, {
			card: {
				slug,
				name: collectionName(c.name),
				kind: 'collection',
				description: c.overview ?? '',
				entries: r.films,
				films: r.films,
				shows: 0,
				verifiedOn: null,
				backdropUrl: art('w1280', c.backdropPath),
				posterUrl: art('w500', c.posterPath),
				posters: [],
				progress: progress(r)
			},
			score: score(r),
			inside: coveredBy(r.ids, sets),
			text: ` ${norm(c.name)}`
		});
	}

	const featured = FEATURED_FRANCHISES.flatMap((s) => all.get(s) ?? []).filter(
		(e) => e.card.films + e.card.shows > 0
	);
	const collection = (id: number) =>
		[...all.values()].find((e) => e.card.kind === 'collection' && collectionId(e.card.slug) === id);
	const prominent = PROMINENT.flatMap(
		(k) => (typeof k === 'number' ? collection(k) : featured.find((e) => e.card.slug === k)) ?? []
	);
	const rest = [
		...featured,
		...[...all.values()].filter((e) => e.card.kind === 'collection' && !e.inside)
	].filter((e) => !prominent.includes(e));
	return {
		prominent: prominent.map((e) => e.card),
		ranked: [
			...rest.sort((a, b) => b.score - a.score).map((e) => e.card),
			// Without TMDB the well-known Wikidata series stand in for its collections.
			...(on ? [] : await featuredSeries(db).catch(() => [] as FranchiseCard[]))
		],
		all
	};
}

/** Hub entries whose name holds every typed word, best known first. Finds what the front page leaves out, but nothing twice. */
export function searchHub(hub: Hub, query: string): FranchiseCard[] {
	const words = norm(query).split(' ').filter(Boolean);
	if (!words.length) return [];
	return [...hub.all.values()]
		.filter((e) => !e.inside?.same && e.card.films + e.card.shows > 0)
		.filter((e) => words.every((w) => e.text.includes(` ${w}`)))
		.sort((a, b) => b.score - a.score)
		.map((e) => e.card);
}

/** The home row: the large cards first, then the best-known collections; on a page of one kind, those that have any of it. */
export async function listFeatured(
	db: Db,
	limit = 24,
	scope: MediaScope = 'all'
): Promise<FranchiseCard[]> {
	const hub = await loadHub(db);
	return [...hub.prominent, ...hub.ranked]
		.filter((c) => scope === 'all' || (scope === 'show' ? c.shows : c.films) > 0)
		.slice(0, limit);
}

/** What belongs inside a sourced universe: the files it links to and the TMDB collections it fully contains. */
export async function partsOf(db: Db, slug: string, userId?: string): Promise<FranchiseCard[]> {
	const [hub, links] = await Promise.all([
		loadHub(db, userId),
		db
			.select({ child: franchiseLinks.childSlug })
			.from(franchiseLinks)
			.where(eq(franchiseLinks.parentSlug, slug))
	]);
	const children = new Set(links.map((l) => l.child));
	return [...hub.all.entries()]
		.filter(([s, e]) => children.has(s) || (e.inside?.slug === slug && !e.inside.same))
		.sort((a, b) => b[1].score - a[1].score)
		.map(([, e]) => e.card);
}

/** Collections named in a search, as light hits. One that a sourced file already covers is left to the file. */
export async function findCollections(db: Db, query: string, limit = 3): Promise<FranchiseHit[]> {
	const words = norm(query).split(' ').filter(Boolean).slice(0, 4);
	if (!tmdbEnabled() || !words.some((w) => w.length >= 2)) return [];
	const hits = (await db.execute(sql`
		select c.id, c.name, array_agg(films.id) as ids
		from collections c join collection_members m on m.collection_id = c.id join films on films.tmdb_id = m.tmdb_id
		where ${sql.join(
			words.map((w) => sql`ml_norm(c.name) ~ ${'(^| )' + w}`),
			sql` and `
		)} and ${visible({}, { allowB: true })}
		group by c.id, c.name having count(*) >= 2
		order by (select sum(k.votes) from collection_members k where k.collection_id = c.id) desc
		limit ${limit * 2}`)) as { rows: { id: number; name: string; ids: string[] }[] };
	if (!hits.rows.length) return [];
	const files: Sets = new Map();
	for (const e of await db
		.select({ slug: franchiseEntries.franchiseSlug, film: franchiseEntries.filmId })
		.from(franchiseEntries)
		.where(sql`${franchiseEntries.filmId} is not null and ${franchiseEntries.type} = 'film'`))
		files.set(e.slug, (files.get(e.slug) ?? new Set()).add(e.film!));
	return hits.rows
		.filter((h) => !coveredBy(h.ids, files)?.same)
		.slice(0, limit)
		.map((h) => ({
			slug: collectionSlug(h.id, h.name),
			name: collectionName(h.name),
			kind: 'collection',
			films: h.ids.length,
			shows: 0,
			wikidata: null
		}));
}

/** A film's own TMDB collection: the films of it we hold, by release date. */
export async function collectionOfFilm(db: Db, filmId: string) {
	if (!tmdbEnabled()) return null;
	const [c] = await db
		.select({ id: collections.id, name: collections.name })
		.from(collections)
		.innerJoin(collectionMembers, eq(collectionMembers.collectionId, collections.id))
		.innerJoin(films, eq(films.tmdbId, collectionMembers.tmdbId))
		.where(eq(films.id, filmId))
		.limit(1);
	if (!c) return null;
	const ids = await db
		.select({ id: films.id })
		.from(collectionMembers)
		.innerJoin(films, eq(films.tmdbId, collectionMembers.tmdbId))
		.where(eq(collectionMembers.collectionId, c.id))
		.orderBy(sql`${collectionMembers.releaseDate} asc nulls last`, asc(films.id));
	const list = await filmsByIds(
		db,
		ids.map((r) => r.id)
	);
	return {
		name: collectionName(c.name),
		href: `/franchises/${collectionSlug(c.id, c.name)}`,
		films: list
	};
}

/**
 * One TMDB collection in the shape of a franchise page. Release order comes from TMDB's dates and there is never a story
 * order: no source gives one. A film we do not hold keeps its place by name; one without a date is not announced as anything.
 */
export async function getCollection(
	db: Db,
	slug: string,
	userId?: string
): Promise<FranchiseDetail | null> {
	const id = collectionId(slug);
	if (!tmdbEnabled() || !id) return null;
	const [c] = await db.select().from(collections).where(eq(collections.id, id));
	if (!c) return null;
	const [members, shown, hidden, open] = await Promise.all([
		db.select().from(collectionMembers).where(eq(collectionMembers.collectionId, id)),
		db
			.select({ ...summaryCols, tmdbId: films.tmdbId })
			.from(films)
			.innerJoin(collectionMembers, eq(collectionMembers.tmdbId, films.tmdbId))
			.where(
				and(eq(collectionMembers.collectionId, id), visible({}, { allowB: true, named: true }))
			),
		db
			.select({ tmdbId: films.tmdbId })
			.from(films)
			.innerJoin(collectionMembers, eq(collectionMembers.tmdbId, films.tmdbId))
			.where(and(eq(collectionMembers.collectionId, id), eq(films.tier, 'C'))),
		db
			.select({ id: films.id })
			.from(films)
			.innerJoin(collectionMembers, eq(collectionMembers.tmdbId, films.tmdbId))
			.where(and(eq(collectionMembers.collectionId, id), visible({}, { allowB: true })))
	]);
	// The same bar as the hub: two films anyone may see.
	if (open.length < 2) return null;
	const seen = new Set(
		userId
			? (
					await db
						.selectDistinct({ id: watchEvents.filmId })
						.from(watchEvents)
						.where(
							and(
								eq(watchEvents.userId, userId),
								inArray(
									watchEvents.filmId,
									shown.map((f) => f.id)
								)
							)
						)
				).map((r) => r.id)
			: []
	);
	const byTmdb = new Map(shown.map(({ tmdbId, ...f }) => [tmdbId, toSummary(f)]));
	const never = new Set(hidden.map((h) => h.tmdbId));
	const today = new Date().toISOString().slice(0, 10);
	const entries = members
		.filter((m) => !never.has(m.tmdbId) && (byTmdb.has(m.tmdbId) || m.releaseDate))
		.sort(
			(a, b) =>
				(a.releaseDate ?? '9999').localeCompare(b.releaseDate ?? '9999') || a.tmdbId - b.tmdbId
		)
		.map((m, position): TimelineEntry => {
			const film = byTmdb.get(m.tmdbId) ?? null;
			return {
				position,
				title: film?.title ?? m.title,
				year: m.releaseDate ? Number(m.releaseDate.slice(0, 4)) : (film?.year ?? null),
				type: m.releaseDate && m.releaseDate > today ? 'upcoming' : 'film',
				releaseDate: m.releaseDate,
				group: null,
				continuity: null,
				releaseOrder: position + 1,
				storyOrder: null,
				releaseSource: 'tmdb',
				storySource: null,
				confidence: 'reviewed',
				seasons: null,
				note: null,
				verifiedOn: null,
				film,
				watched: userId && film ? seen.has(film.id) : null
			};
		});
	const checked = c.fetchedAt.toISOString().slice(0, 10);
	const files: Sets = new Map();
	const parent = await db.execute(sql`
		select e.franchise_slug as slug, f.name, array_agg(e.film_id) as ids from franchise_entries e
		join franchises f on f.slug = e.franchise_slug
		where e.film_id is not null and e.type = 'film' group by 1, 2`);
	const names = new Map<string, string>();
	for (const r of (parent as { rows: { slug: string; name: string; ids: string[] }[] }).rows) {
		files.set(r.slug, new Set(r.ids));
		names.set(r.slug, franchiseTitle(r));
	}
	const inside = coveredBy(
		open.map((o) => o.id),
		files
	);
	return {
		slug: collectionSlug(id, c.name),
		name: collectionName(c.name),
		kind: 'collection',
		description: c.overview ?? '',
		backdropUrl: art('w1280', c.backdropPath),
		posterUrl: art('w500', c.posterPath),
		orderNote:
			'Films and release dates come from TMDB. There is no story order because no source we use gives one.',
		verifiedOn: checked,
		sources: [
			{
				id: 'tmdb',
				url: `https://www.themoviedb.org/collection/${id}`,
				publisher: 'TMDB',
				title: c.name,
				accessed: checked
			}
		],
		groups: [],
		continuities: [],
		entries,
		related: inside
			? [{ slug: inside.slug, name: names.get(inside.slug)!, note: null, direction: 'parent' }]
			: [],
		personal: !!userId
	};
}
