import { describe, expect, it } from 'vitest';
import { buildAffinity, type LibraryRow } from '../../src/lib/server/reco/affinity';

const lookup = new Map([
	['f1', { genres: ['g1'], directors: ['d1'] }],
	['f2', { genres: ['g2'], directors: ['d2'] }]
]);
const row = (filmId: string, o: Partial<LibraryRow> = {}): LibraryRow => ({
	filmId,
	watchlist: false,
	favorite: false,
	rating: null,
	watched: false,
	...o
});

describe('buildAffinity', () => {
	it('centres ratings at 5.5: high is positive, low negative', () => {
		const a = buildAffinity([row('f1', { rating: 9 }), row('f2', { rating: 2 })], lookup);
		expect(a.genres.get('g1')!).toBeGreaterThan(0);
		expect(a.genres.get('g2')!).toBeLessThan(0);
		expect(a.directors.get('d1')!).toBeGreaterThan(0);
		expect(a.signals).toBe(2);
	});

	it('favorite adds and watched adds a little', () => {
		const rated = buildAffinity([row('f1', { rating: 8 })], lookup).genres.get('g1')!;
		const fav = buildAffinity([row('f1', { rating: 8, favorite: true })], lookup).genres.get('g1')!;
		const watched = buildAffinity([row('f1', { rating: 8, watched: true })], lookup).genres.get(
			'g1'
		)!;
		expect(fav).toBeGreaterThan(watched);
		expect(watched).toBeGreaterThan(rated);
	});

	it('ignores unrated, unwatched, unfavorited rows and unknown films', () => {
		const a = buildAffinity([row('f1', { watchlist: true }), row('zz', { rating: 10 })], lookup);
		expect(a.signals).toBe(0);
		expect(a.genres.size).toBe(0);
	});

	it('is deterministic and order independent', () => {
		const rows = [row('f1', { rating: 9 }), row('f2', { watched: true })];
		expect(buildAffinity(rows, lookup)).toEqual(buildAffinity([...rows].reverse(), lookup));
	});
});
