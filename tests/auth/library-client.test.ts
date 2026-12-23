import { describe, expect, it } from 'vitest';
import { applyOptimistic, loginHref, type FilmState } from '../../src/lib/library-client';

describe('loginHref', () => {
	it('builds a login href that round-trips the target', () => {
		expect(loginHref('/library', '?tab=watched')).toBe('/login?next=%2Flibrary%3Ftab%3Dwatched');
	});
});

describe('applyOptimistic', () => {
	const s: FilmState = { watchlist: true, favorite: false, rating: null, watched: false };
	it('toggles watchlist and favorite', () => {
		expect(applyOptimistic(s, { action: 'watchlist', on: false }).watchlist).toBe(false);
		expect(applyOptimistic(s, { action: 'favorite', on: true }).favorite).toBe(true);
	});
	it('sets and clears rating', () => {
		expect(applyOptimistic(s, { action: 'rating', rating: 8 }).rating).toBe(8);
		expect(
			applyOptimistic({ ...s, rating: 8 }, { action: 'rating', rating: null }).rating
		).toBeNull();
	});
	it('watched removes from watchlist; undo restores it when asked', () => {
		const w = applyOptimistic(s, { action: 'watched' });
		expect(w).toMatchObject({ watched: true, watchlist: false });
		expect(applyOptimistic(w, { action: 'undo-watched', restoreWatchlist: true })).toMatchObject({
			watched: false,
			watchlist: true
		});
		expect(applyOptimistic(w, { action: 'undo-watched', restoreWatchlist: false })).toMatchObject({
			watched: false,
			watchlist: false
		});
	});
	it('does not mutate its input', () => {
		applyOptimistic(s, { action: 'watched' });
		expect(s.watchlist).toBe(true);
	});
});
