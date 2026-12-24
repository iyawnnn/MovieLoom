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
	verifiedOn: string | null;
	/** The catalog film, when this entry is a stored film the visitor may see. */
	film: FilmSummary | null;
	/** Signed-in viewers only: this film is in their watched log. Null when unknown (not signed in, or not a catalog film). */
	watched: boolean | null;
}

export interface ArrangeOptions {
	order: ViewOrder;
	moviesOnly: boolean;
	/** Story order restarts per continuity; ignored for release order. */
	continuity?: string | null;
}

export interface Arranged {
	items: TimelineEntry[];
	/** Entries the chosen view cannot place (no sourced story position): listed after, never given a number. */
	unplaced: TimelineEntry[];
}

const byDate = (a: TimelineEntry, b: TimelineEntry) =>
	(a.releaseDate ?? (a.year !== null ? `${a.year}-12-31` : '9999')).localeCompare(
		b.releaseDate ?? (b.year !== null ? `${b.year}-12-31` : '9999')
	) ||
	(a.releaseOrder ?? 1e9) - (b.releaseOrder ?? 1e9) ||
	a.position - b.position;

export function arrange(entries: TimelineEntry[], o: ArrangeOptions): Arranged {
	const pool = entries.filter((e) => !o.moviesOnly || e.type === 'film');
	if (o.order === 'release') return { items: [...pool].sort(byDate), unplaced: [] };
	const inScope = pool.filter((e) => !o.continuity || e.continuity === o.continuity);
	const placed = inScope.filter((e) => e.storyOrder !== null);
	return {
		items: placed.sort((a, b) => a.storyOrder! - b.storyOrder! || a.position - b.position),
		unplaced: inScope.filter((e) => e.storyOrder === null).sort(byDate)
	};
}

/** The first catalog film in the viewing order the viewer has not watched; null when none is left or nothing is known. */
export function nextUnwatched(items: TimelineEntry[]): TimelineEntry | null {
	return items.find((e) => e.film !== null && e.watched === false) ?? null;
}

export function progress(items: TimelineEntry[]): { watched: number; total: number } | null {
	const films = items.filter((e) => e.film !== null && e.watched !== null);
	return films.length
		? { watched: films.filter((e) => e.watched).length, total: films.length }
		: null;
}

/** Entry types in the order a viewer expects them, for labels. */
export const TYPE_LABEL: Record<EntryType, string> = {
	film: 'Film',
	tv: 'Series',
	special: 'Special',
	short: 'Short',
	upcoming: 'Upcoming'
};
