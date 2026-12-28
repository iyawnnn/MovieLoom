// Franchise timelines: shapes shared by server and UI, and the pure ordering rules. Nothing here knows any franchise:
// release order is derived from dates, story order exists only where a source gave it (entry.storyOrder).
import type { FilmSummary } from './types';

export type EntryType = 'film' | 'tv' | 'special' | 'short' | 'upcoming';
export type Confidence = 'official' | 'reviewed' | 'uncertain';
export type ViewOrder = 'release' | 'story';

export interface TimelineEntry {
	position: number;
	title: string;
	year: number | null;
	type: EntryType;
	releaseDate: string | null;
	group: string | null;
	continuity: string | null;
	releaseOrder: number | null;
	storyOrder: number | null;
	releaseSource: string | null;
	storySource: string | null;
	confidence: Confidence;
	note: string | null;
	/** The seasons of a show this entry stands for; null is the whole title. */
	seasons: number[] | null;
	verifiedOn: string | null;
	/** The catalog title, when this entry is a stored film the visitor may see. */
	film: FilmSummary | null;
	/** Signed-in viewers only: this film is in their watched log. Null when unknown (not signed in, or not a catalog film). */
	watched: boolean | null;
}

/** What a timeline lists: films, films and TV shows, or everything the sources list (specials and shorts too). */
export type Show = 'movies' | 'titles' | 'all';

export interface ArrangeOptions {
	order: ViewOrder;
	show: Show;
	/** Story order restarts per continuity; ignored for release order. */
	continuity?: string | null;
}

export interface Arranged {
	items: TimelineEntry[];
	/** Entries the chosen view cannot place (no sourced story position): listed after, never given a number. */
	unplaced: TimelineEntry[];
}

/** An announced film is a movie too; series, specials and shorts are not. */
export const isMovie = (e: TimelineEntry) => e.type === 'film' || e.type === 'upcoming';
const within = (show: Show) => (e: TimelineEntry) =>
	show === 'all' || isMovie(e) || (show === 'titles' && e.type === 'tv');

/** The views worth offering, narrowest first. One film is no movie order: such a franchise starts at everything it has. */
export function viewsOf(entries: TimelineEntry[]): Show[] {
	const sizes = new Set<number>([0]);
	return (['movies', 'titles', 'all'] as const).filter((v) => {
		const n = entries.filter(within(v)).length;
		if (v === 'movies' && n < 2 && n < entries.length) return false;
		return !sizes.has(n) && sizes.add(n);
	});
}

/** "Season 2", "Seasons 3 to 5"; null for a whole title. */
export function seasonsLabel(seasons: number[] | null): string | null {
	if (!seasons?.length) return null;
	const s = [...seasons].sort((a, b) => a - b);
	if (s.length === 1) return `Season ${s[0]}`;
	const run = s.every((n, i) => n === s[0] + i);
	return `Seasons ${run && s.length > 2 ? `${s[0]} to ${s.at(-1)}` : s.join(', ').replace(/, (\d+)$/, ' and $1')}`;
}

/** Released by `today` (YYYY-MM-DD), so it can be watched. Nothing unreleased is counted or suggested. */
export const isOut = (e: TimelineEntry, today = new Date().toISOString().slice(0, 10)) =>
	e.releaseDate
		? e.releaseDate <= today
		: e.type !== 'upcoming' && (e.year === null || e.year <= Number(today.slice(0, 4)));

const byDate = (a: TimelineEntry, b: TimelineEntry) =>
	(a.releaseDate ?? (a.year !== null ? `${a.year}-12-31` : '9999')).localeCompare(
		b.releaseDate ?? (b.year !== null ? `${b.year}-12-31` : '9999')
	) ||
	(a.releaseOrder ?? 1e9) - (b.releaseOrder ?? 1e9) ||
	a.position - b.position;

export function arrange(entries: TimelineEntry[], o: ArrangeOptions): Arranged {
	const pool = entries.filter(within(o.show));
	if (o.order === 'release') return { items: [...pool].sort(byDate), unplaced: [] };
	const inScope = pool.filter((e) => !o.continuity || e.continuity === o.continuity);
	const placed = inScope.filter((e) => e.storyOrder !== null);
	return {
		items: placed.sort((a, b) => a.storyOrder! - b.storyOrder! || a.position - b.position),
		unplaced: inScope.filter((e) => e.storyOrder === null).sort(byDate)
	};
}

/** The first released catalog film in the viewing order the viewer has not watched; null when none is left or nothing is known. */
export function nextUnwatched(items: TimelineEntry[]): TimelineEntry | null {
	return items.find((e) => e.film !== null && e.watched === false && isOut(e)) ?? null;
}

export function progress(items: TimelineEntry[]): { watched: number; total: number } | null {
	// By title: a show whose seasons stand in several places is still one show to have watched.
	const titles = new Map(
		items.flatMap((e) =>
			e.film !== null && e.watched !== null && isOut(e) ? [[e.film.id, e.watched] as const] : []
		)
	);
	return titles.size
		? { watched: [...titles.values()].filter(Boolean).length, total: titles.size }
		: null;
}

/** The continuities whose sourced story order differs from their release order: only there is it a choice worth offering. */
export function storyContinuities(items: TimelineEntry[]): string[] {
	const keys = new Set(
		items.flatMap((e) => (e.continuity && e.storyOrder !== null ? [e.continuity] : []))
	);
	return [...keys].filter((continuity) => {
		const story = arrange(items, { order: 'story', show: 'all', continuity }).items;
		return [...story].sort(byDate).some((e, i) => e !== story[i]);
	});
}

export interface Section {
	key: string;
	name: string;
	items: TimelineEntry[];
}
export interface Sections {
	by: 'group' | 'continuity';
	/** The parts follow one another (phases), so opening one at a time keeps the order. False: they overlap in time. */
	inSequence: boolean;
	list: Section[];
}

/**
 * The parts a long collection can be browsed by, each listed once, in order of its first title. Three or more continuities
 * are several separate stories, so they are the parts; otherwise the groups the source gives (phases, eras, trilogies) are.
 * Null when there is nothing to divide.
 */
export function sectionsOf(
	f: { groups: { key: string; name: string }[]; continuities: { key: string; name: string }[] },
	items: TimelineEntry[]
): Sections | null {
	if (items.length <= 6) return null;
	const by = f.continuities.length > 2 || !f.groups.length ? 'continuity' : 'group';
	const names = new Map((by === 'group' ? f.groups : f.continuities).map((x) => [x.key, x.name]));
	const parts = new Map<string, Section>();
	const rest: TimelineEntry[] = [];
	const visits: string[] = [];
	const films = items.some(isMovie);
	for (const e of items) {
		const key = e[by];
		const name = key === null ? undefined : names.get(key);
		if (key === null || !name) {
			rest.push(e);
			continue;
		}
		if ((isMovie(e) || !films) && visits.at(-1) !== key) visits.push(key);
		const part = parts.get(key) ?? { key, name, items: [] };
		parts.set(key, part);
		part.items.push(e);
	}
	if (parts.size < 2) return null;
	return {
		by,
		inSequence: new Set(visits).size === visits.length,
		list: [
			...parts.values(),
			...(rest.length ? [{ key: 'other', name: 'Other titles', items: rest }] : [])
		]
	};
}

/** "1978–1987", for a list of entries; empty when no year is known. */
export function yearSpan(items: TimelineEntry[]): string {
	const years = items.flatMap((e) => (e.year === null ? [] : [e.year]));
	if (!years.length) return '';
	const [a, b] = [Math.min(...years), Math.max(...years)];
	return a === b ? String(a) : `${a}–${b}`;
}

/** A source's title as a link label: without the lookup details the research files keep in it. */
export const sourceLabel = (title: string) =>
	title
		.replace(/\s*\([^)]*(?:wbgetentities|QID)[^)]*\)/g, '')
		.replace(/\s*\(Q\d+\)/g, '')
		.replace(/Q\d+ \(([^)]+)\)/g, '$1')
		.replace(/\s*(?:listed )?by QIDs?/g, '');

/** A research note in a reader's words: the files write field names, file names and source ids. Nothing is added or left out. */
export const plainNote = (note: string, sources: { id: string; title: string }[] = []) =>
	note
		.replace(/\breleaseOrder\b/g, 'release order')
		.replace(/\bstoryOrder\b/g, 'story order')
		.replace(/\breleaseDate\b/g, 'release date')
		.replace(/\breleaseSource\b/g, 'the release source')
		.replace(/\b([a-z-]+)\.json\b/g, 'the “$1” collection')
		.replace(/\b(this|whole) file\b/g, '$1 collection')
		.replace(
			/\b(this|the) Wikidata item with this title \(Q\d+\)/g,
			'$1 Wikidata item with this title'
		)
		.replace(/\s*\(Q\d+\)/g, '')
		.replace(/\bQID(s?)\b/g, 'Wikidata id$1')
		.replace(/\bnull\b/g, 'empty')
		.replace(/\bs\d+\b/g, (id) => {
			const s = sources.find((x) => x.id === id);
			return s ? `“${sourceLabel(s.title)}”` : id;
		})
		.replace(/(?:^|[.:] )(?:release|story) (?:order|date)/g, (s) =>
			s.replace(/[rs]/, (c) => c.toUpperCase())
		);

/** Entry types in the order a viewer expects them, for labels. */
export const TYPE_LABEL: Record<EntryType, string> = {
	film: 'Film',
	tv: 'TV show',
	special: 'Special',
	short: 'Short',
	upcoming: 'Upcoming'
};
