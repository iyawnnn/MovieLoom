import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	forAccount,
	loadStates,
	markWatched,
	quickActions,
	rate,
	setFlag,
	stateOf,
	toasts
} from '../../src/lib/library-state.svelte';
import { watchedHere } from '../../src/lib/watched';

const film = { id: 'Q1', title: 'One' };
let sent: { method: string; body: Record<string, unknown> | null }[] = [];
let fail = false;
let held: Record<string, unknown> = {};

beforeEach(() => {
	sent = [];
	fail = false;
	held = {
		Q1: { watchlist: true, watching: false, favorite: false, rating: null, watched: false }
	};
	vi.stubGlobal('fetch', (_: string, init?: RequestInit) => {
		const body = init?.body ? (JSON.parse(init.body as string) as Record<string, unknown>) : null;
		sent.push({ method: init?.method ?? 'GET', body });
		if (fail && body) return Promise.resolve(new Response('no', { status: 500 }));
		return Promise.resolve(
			Response.json(
				body ? { ok: true, ...(body.action === 'watched' ? { eventId: 7 } : {}) } : { states: held }
			)
		);
	});
	forAccount('a');
});
afterEach(() => {
	forAccount('nobody');
	watchedHere.clear();
	vi.unstubAllGlobals();
});
const posts = () => sent.flatMap((s) => (s.body ? [s.body] : []));

describe('quick actions', () => {
	it('asks for the library once, however many cards ask', async () => {
		await Promise.all([loadStates(), loadStates(), loadStates()]);
		await loadStates();
		expect(sent).toHaveLength(1);
		expect(stateOf('Q1').watchlist).toBe(true);
		expect(stateOf('Q2').watchlist).toBe(false);
	});
	it('marks watched, and Undo takes back that one event and restores the watchlist', async () => {
		await markWatched(film);
		expect(stateOf('Q1')).toMatchObject({ watched: true, watchlist: false });
		expect(watchedHere.get('Q1')).toBe(true);
		expect(toasts.now).toMatchObject({
			message: 'Marked as watched',
			detail: 'Removed from your watchlist'
		});
		await toasts.now!.undo!();
		expect(stateOf('Q1')).toMatchObject({ watched: false, watchlist: true });
		expect(watchedHere.get('Q1')).toBe(false);
		expect(posts()[1]).toMatchObject({
			action: 'undo-watched',
			eventId: 7,
			restoreWatchlist: true
		});
	});
	it('never deletes an older watch history from a card', async () => {
		held = { Q1: { ...(held.Q1 as object), watchlist: false, watched: true } };
		await markWatched(film);
		expect(posts()).toEqual([]);
		expect(toasts.now?.message).toBe('Already in your watched history');
	});
	it('puts Watching back when a watchlist change is undone', async () => {
		held = { Q1: { ...(held.Q1 as object), watchlist: false, watching: true } };
		await setFlag(film, 'watchlist', true);
		expect(stateOf('Q1')).toMatchObject({ watchlist: true, watching: false });
		await toasts.now!.undo!();
		expect(stateOf('Q1')).toMatchObject({ watchlist: false, watching: true });
	});
	it('offers a card only Watchlist, Watched and Favorite, each with its own state', async () => {
		await loadStates();
		const offered = () => quickActions(film).map((a) => [a.label, a.on]);
		expect(offered()).toEqual([
			['Watchlist', true],
			['Watched', false],
			['Favorite', false]
		]);
		await quickActions(film)[2].fire();
		expect(offered()[2]).toEqual(['Favorite', true]);
	});
	it('rates from the title page without a toast', async () => {
		await rate('Q1', 8);
		expect(stateOf('Q1').rating).toBe(8);
		expect(toasts.now).toBeNull();
	});
	it('rolls back and says so when a save fails', async () => {
		await loadStates();
		fail = true;
		await setFlag(film, 'favorite', true);
		expect(stateOf('Q1').favorite).toBe(false);
		expect(toasts.now).toMatchObject({ error: true, message: 'That did not save. Try again.' });
	});
	it('keeps no mark, toast or late answer for the next account in the tab', async () => {
		await markWatched(film);
		forAccount('b');
		expect(watchedHere.size).toBe(0);
		expect(toasts.now).toBeNull();
		const late = markWatched(film);
		await Promise.resolve();
		forAccount('c');
		await late;
		expect(watchedHere.size).toBe(0);
		expect(toasts.now).toBeNull();
	});
	it('sends one request for a double press, and forgets everything for another account', async () => {
		await Promise.all([setFlag(film, 'favorite', true), setFlag(film, 'favorite', true)]);
		expect(posts()).toHaveLength(1);
		forAccount('b');
		expect(stateOf('Q1').favorite).toBe(false);
		expect(toasts.now).toBeNull();
	});
});
