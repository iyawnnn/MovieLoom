import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import {
	applyOptimistic,
	fetchStates,
	postLibrary,
	type FilmState,
	type OptimisticAction
} from './library-client';
import { watchedHere } from './watched';

// The signed-in viewer's library as this tab knows it, behind every card and title page, and the one toast that answers a
// change. Written in the browser only: on the server this module is shared by every visitor.

/** A title a card can act on. */
export interface Titled {
	id: string;
	title: string;
}
export interface Toast {
	id: number;
	message: string;
	detail?: string;
	undo?: () => unknown;
	error?: boolean;
}
type Flag = 'watchlist' | 'watching' | 'favorite';

const NONE: FilmState = {
	watchlist: false,
	watching: false,
	favorite: false,
	rating: null,
	watched: false
};
/** Set once hydrated: the served page has no card buttons, since cached pages are the same for everyone. */
export const viewer = $state({ signedIn: false });
/** The title whose "More" sheet is open; the layout holds that one sheet (QuickSheet). */
export const more = $state<{ film: Titled | null }>({ film: null });
export const toasts = $state<{ now: Toast | null }>({ now: null });
const states = new SvelteMap<string, FilmState>();
const saving = new SvelteSet<string>();
/** The watch event this tab added to a title, and what the title was before it. */
// eslint-disable-next-line svelte/prefer-svelte-reactivity -- nothing on screen reads it
const added = new Map<string, { eventId: number; was: FilmState }>();
let owner = '';
let loading: Promise<void> | null = null;
let n = 0;

export const stateOf = (id: string): FilmState => states.get(id) ?? NONE;
export const isSaving = (id: string) => saving.has(id);

/** Another account, or none: nothing of the last one stays. Called before any page mounts and says what it knows. */
export function forAccount(id: string) {
	if (id !== owner) {
		forgetStates();
		added.clear();
		watchedHere.clear();
		toasts.now = more.film = null;
	}
	owner = id;
}
/** A change was saved some other way: read the library again when it is next needed. */
export function forgetStates() {
	states.clear();
	loading = null;
}
/** The state a page was just served with, which is newer than the list. */
export const know = (id: string, s: FilmState) => states.set(id, s);

/** One request for the whole library, the first time any card needs it. */
export function loadStates(): Promise<void> {
	return (loading ??= (async () => {
		const mine = owner;
		try {
			const all = await fetchStates();
			if (mine !== owner) return;
			for (const [id, s] of Object.entries(all)) if (!states.has(id)) states.set(id, s);
		} catch (e) {
			loading = null;
			throw e;
		}
	})());
}

function say(t: Omit<Toast, 'id'>) {
	toasts.now = { id: ++n, ...t };
}
const complain = (e: unknown) =>
	say({
		message: e instanceof Error ? e.message : 'That did not save. Try again.',
		error: true
	});

/** Shows the change at once, saves it, and puts the old state back if that fails. Null when nothing was saved. */
async function save(
	id: string,
	next: (now: FilmState) => { change: OptimisticAction; body: Record<string, unknown> }
) {
	if (saving.has(id)) return null;
	saving.add(id);
	const mine = owner;
	let was: FilmState | undefined;
	try {
		if (!states.has(id)) await loadStates();
		if (mine !== owner) return null;
		was = stateOf(id);
		const { change, body } = next(was);
		states.set(id, applyOptimistic(was, change));
		const res = await postLibrary({ ...body, filmId: id });
		return mine === owner ? { was, res } : null;
	} catch (e) {
		if (mine !== owner) return null; // the answer belongs to an account that has left
		if (was) states.set(id, was);
		complain(e);
		return null;
	} finally {
		saving.delete(id);
	}
}

const WORDS: Record<Flag, [on: string, off: string]> = {
	watchlist: ['Added to your watchlist', 'Removed from your watchlist'],
	watching: ['Marked as watching', 'No longer under Watching'],
	favorite: ['Added to your favorites', 'Removed from your favorites']
};
/** `quiet`: the page already shows the new state beside the button. */
export async function setFlag(film: Titled, flag: Flag, on: boolean, quiet = false) {
	const done = await save(film.id, () => ({
		change: { action: flag, on },
		body: { action: flag, on }
	}));
	if (!done || quiet) return;
	const { was } = done;
	// Watchlist and Watching replace each other, so taking one back can mean setting the other.
	const back: [Flag, boolean] =
		flag !== 'favorite' && was.watching
			? ['watching', true]
			: flag !== 'favorite' && was.watchlist
				? ['watchlist', true]
				: [flag, !on];
	say({
		message: WORDS[flag][on ? 0 : 1],
		detail: film.title,
		undo: () => setFlag(film, ...back, true)
	});
}

export const rate = (id: string, rating: number | null) =>
	save(id, () => ({
		change: { action: 'rating', rating },
		body: { action: 'rating', rating }
	}));

/** What a card offers, as buttons over its picture or as a sheet on touch. Rating and Watching live on the title page. */
export function quickActions(film: Titled) {
	const now = stateOf(film.id);
	const watched = now.watched && !now.watching;
	return [
		{
			icon: 'bookmark',
			label: 'Watchlist',
			on: now.watchlist,
			title: now.watchlist ? 'On your watchlist' : 'Add to watchlist',
			fire: () => setFlag(film, 'watchlist', !stateOf(film.id).watchlist)
		},
		{
			icon: 'check',
			label: 'Watched',
			on: watched,
			title: watched ? 'Watched' : 'Mark as watched',
			fire: () => markWatched(film)
		},
		{
			icon: 'heart',
			label: 'Favorite',
			on: now.favorite,
			title: now.favorite ? 'One of your favorites' : 'Add to favorites',
			fire: () => setFlag(film, 'favorite', !stateOf(film.id).favorite)
		}
	] as const;
}

export const react = (id: string, reaction: FilmState['reaction'] & string) =>
	save(id, (now) => {
		const next = now.reaction === reaction ? null : reaction;
		return {
			change: { action: 'reaction', reaction: next },
			body: { action: 'reaction', reaction: next }
		};
	});

/** Marks watched, or takes back what this tab marked. Older history is only removed in the Library, where it can be seen. */
export async function markWatched(film: Titled) {
	const mine = owner;
	try {
		if (!states.has(film.id)) await loadStates();
	} catch (e) {
		return mine === owner ? complain(e) : undefined;
	}
	if (mine !== owner) return;
	const now = stateOf(film.id);
	if (now.watched && !now.watching) {
		const mine = added.get(film.id);
		// Taking it off later is not an undo: it does not put the title back on a list.
		if (mine) return unmark(film, mine.eventId, { ...mine.was, watchlist: false, watching: false });
		return say({
			message: 'Already in your watched history',
			detail: 'You can take it out in your Library.'
		});
	}
	const done = await save(film.id, () => ({
		change: { action: 'watched' },
		body: { action: 'watched' }
	}));
	if (!done || typeof done.res.eventId !== 'number') return;
	const { was } = done;
	const eventId = done.res.eventId;
	added.set(film.id, { eventId, was });
	watchedHere.set(film.id, true);
	say({
		message: 'Marked as watched',
		detail: was.watchlist
			? 'Removed from your watchlist'
			: was.watching
				? 'No longer under Watching'
				: film.title,
		undo: () => unmark(film, eventId, was)
	});
}

async function unmark(film: Titled, eventId: number, was: FilmState) {
	const restore = { restoreWatchlist: was.watchlist, restoreWatching: !!was.watching };
	const done = await save(film.id, () => ({
		change: { action: 'undo-watched', ...restore, stillWatched: was.watched },
		body: { action: 'undo-watched', eventId, ...restore }
	}));
	if (!done) return;
	added.delete(film.id);
	if (done.res.ok) watchedHere.set(film.id, was.watched);
	else {
		forgetStates();
		say({ message: 'Could not undo. It may already be removed.', error: true });
	}
}
