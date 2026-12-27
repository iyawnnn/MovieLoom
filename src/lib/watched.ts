import { SvelteMap } from 'svelte/reactivity';

/** What this tab has marked (true) or unmarked (false), for lists it already holds. Written in the browser only. */
export const watchedHere = new SvelteMap<string, boolean>();
