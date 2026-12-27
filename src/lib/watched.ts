import { SvelteMap } from 'svelte/reactivity';

/** Loads that leave out watched films depend on this key: marking or unmarking a film reruns them in place. */
export const WATCHED = 'movieloom:watched';
/** What this tab has marked (true) or unmarked (false), for lists it already holds. Written in the browser only. */
export const watchedHere = new SvelteMap<string, boolean>();
