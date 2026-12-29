// Client-side library logic: optimistic state transitions, the JSON call to /api/library and the login href.

export interface FilmState {
	watchlist: boolean;
	/** In the middle of a show; never set for a film. */
	watching?: boolean;
	favorite: boolean;
	rating: number | null;
	/** Something in the watch log. A show being watched again has both; the page then shows it as Watching. */
	watched: boolean;
	/** "More like this" or "Not for me": optional, and only shapes For you. */
	reaction?: 'like' | 'dislike' | null;
}

export type OptimisticAction =
	| { action: 'reaction'; reaction: 'like' | 'dislike' | null }
	| { action: 'watchlist' | 'watching' | 'favorite'; on: boolean }
	| { action: 'rating'; rating: number | null }
	| { action: 'watched' }
	| {
			action: 'undo-watched';
			restoreWatchlist: boolean;
			restoreWatching?: boolean;
			/** Watched before the event being taken back. */
			stillWatched?: boolean;
	  };

/** What the UI shows before the server confirms. Pure, so a failed call just restores the previous state. */
export function applyOptimistic(s: FilmState, a: OptimisticAction): FilmState {
	switch (a.action) {
		case 'watchlist':
			return { ...s, watchlist: a.on, ...(a.on && s.watching ? { watching: false } : {}) };
		case 'watching':
			return { ...s, watching: a.on, watchlist: a.on ? false : s.watchlist };
		case 'favorite':
			return { ...s, favorite: a.on };
		case 'rating':
			return { ...s, rating: a.rating };
		case 'reaction':
			return { ...s, reaction: a.reaction };
		case 'watched':
			return { ...s, watched: true, watchlist: false, ...(s.watching ? { watching: false } : {}) };
		case 'undo-watched':
			return {
				...s,
				watched: a.stillWatched ?? false,
				watchlist: a.restoreWatchlist ? true : s.watchlist,
				...(a.restoreWatching ? { watching: true } : {})
			};
	}
}

export const loginHref = (pathname: string, search = '') =>
	`/login?next=${encodeURIComponent(pathname + search)}`;

/** POSTs one library action. Throws with a user-readable message on any failure. */
export async function postLibrary(body: Record<string, unknown>): Promise<Record<string, unknown>> {
	let res: Response;
	try {
		res = await fetch('/api/library', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body)
		});
	} catch {
		throw new Error('You appear to be offline. Your change was not saved.');
	}
	if (res.status === 401)
		throw new Error('Your session ended. Sign in again to keep your library.');
	if (!res.ok) throw new Error('That did not save. Try again.');
	return (await res.json()) as Record<string, unknown>;
}

/** What the signed-in viewer has done with each title they have touched. */
export async function fetchStates(): Promise<Record<string, FilmState>> {
	const res = await fetch('/api/library').catch(() => null);
	if (!res) throw new Error('You appear to be offline. Try again.');
	if (res.status === 401)
		throw new Error('Your session ended. Sign in again to keep your library.');
	if (!res.ok) throw new Error('Your library could not be read. Try again.');
	return ((await res.json()) as { states: Record<string, FilmState> }).states;
}
