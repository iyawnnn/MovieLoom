// How a title's kind is worded and addressed. One place, so a film and a show can never swap pages or labels.
import type { FilmSummary, MediaKind, MediaScope } from './types';

export const titleHref = (t: { id: string; kind: MediaKind }) =>
	`/${t.kind === 'show' ? 'tv' : 'film'}/${t.id}`;

/** Search for one person's films and shows. Without an id, the exact full name is looked up. */
export const personHref = (name: string, id?: string) =>
	`/search?q=${encodeURIComponent(name)}&person=${id ?? 'name'}`;

/** The `type` in an address (Discover, Search, Library). Left out for "all". */
export const TYPE_PARAM: Record<MediaScope, string | null> = {
	all: null,
	film: 'movies',
	show: 'tv'
};
export const scopeOf = (type: string | null): MediaScope =>
	type === 'movies' ? 'film' : type === 'tv' ? 'show' : 'all';

export const SCOPES: { scope: MediaScope; label: string }[] = [
	{ scope: 'all', label: 'All' },
	{ scope: 'film', label: 'Movies' },
	{ scope: 'show', label: 'TV Shows' }
];

const NOUN: Record<MediaScope, [string, string]> = {
	all: ['title', 'titles'],
	film: ['movie', 'movies'],
	show: ['TV show', 'TV shows']
};
/** "1 movie", "1,204 TV shows", "3 titles". */
export const countOf = (n: number, scope: MediaScope) =>
	`${n.toLocaleString('en-US')} ${NOUN[scope][n === 1 ? 0 : 1]}`;

/** "Miniseries" or "5 seasons"; null for a film or when the number is not known. */
export function runLabel(t: Pick<FilmSummary, 'kind' | 'seasons' | 'mini'>): string | null {
	if (t.kind !== 'show') return null;
	if (t.mini) return 'Miniseries';
	return t.seasons ? `${t.seasons} ${t.seasons === 1 ? 'season' : 'seasons'}` : null;
}

/** What a collection holds: "39 films, 42 TV shows". */
export const holdings = (c: { films: number; shows: number }) =>
	[
		c.films ? `${c.films} ${c.films === 1 ? 'film' : 'films'}` : '',
		c.shows ? `${c.shows} TV ${c.shows === 1 ? 'show' : 'shows'}` : ''
	]
		.filter(Boolean)
		.join(', ');
