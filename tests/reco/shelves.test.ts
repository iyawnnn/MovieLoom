import { describe, expect, it } from 'vitest';
import { forYou, type CatalogFilm } from '../../src/lib/server/reco/shelves';
import type { LibraryRow } from '../../src/lib/server/reco/affinity';
import type { RelatedEdge } from '../../src/lib/server/reco/related';

const c = (id: string, o: Partial<CatalogFilm> = {}): CatalogFilm => ({
	id,
	title: `Title ${id}`,
	tier: 'A',
	mature: false,
	genres: [],
	directors: [],
	popularity: 0,
	...o
});
const row = (filmId: string, o: Partial<LibraryRow> = {}): LibraryRow => ({
	filmId,
	watchlist: false,
	favorite: false,
	rating: null,
	watched: false,
	...o
});
const edge = (filmId: string, relatedId: string): RelatedEdge => ({
	filmId,
	relatedId,
	source: 'wikidata',
	score: 1
});

// three liked genre-g1 films watched => 3 signals
const seen = [
	row('w1', { rating: 9, watched: true }),
	row('w2', { rating: 8, watched: true }),
	row('w3', { rating: 8, watched: true })
];
const base = [
	c('w1', { genres: ['g1'], directors: ['dw'] }),
	c('w2', { genres: ['g1'] }),
	c('w3', { genres: ['g1'] })
];
const user = { events: seen };
const ids = (r: { id: string }[]) => r.map((x) => x.id);

describe('forYou', () => {
	it('recommends by affinity and explains from the user data', () => {
		const out = forYou(
			user,
			[...base, c('n1', { genres: ['g1'] }), c('n2', { genres: ['g9'] })],
			[]
		);
		expect(ids(out)).toEqual(['n1']);
		expect(out[0].reason).toBe('Because you like g1');
	});

	it('uses related edges from a liked film for the reason', () => {
		const out = forYou(user, [...base, c('n1', { genres: ['g1'] })], [edge('w1', 'n1')]);
		expect(out[0].reason).toBe('Because you rated Title w1 highly');
	});

	it('never includes tier C or tier B', () => {
		const cat = [
			...base,
			c('n1', { genres: ['g1'], tier: 'C' }),
			c('n2', { genres: ['g1'], tier: 'B' })
		];
		expect(forYou(user, cat, [])).toEqual([]);
		expect(ids(forYou({ events: [] }, cat, []))).toEqual(['w1', 'w2', 'w3']);
	});

	it('hides mature films unless includeMature', () => {
		const cat = [...base, c('n1', { genres: ['g1'], mature: true })];
		expect(forYou(user, cat, [])).toEqual([]);
		expect(ids(forYou(user, cat, [], { includeMature: true }))).toEqual(['n1']);
	});

	it('never returns watched films', () => {
		expect(ids(forYou(user, base, []))).toEqual([]);
	});

	it('returns at most 2 films per director', () => {
		const cat = [...base];
		for (let i = 1; i <= 4; i++) cat.push(c(`n${i}`, { genres: ['g1'], directors: ['dx'] }));
		cat.push(c('n5', { genres: ['g1'], directors: ['dy'] }));
		expect(ids(forYou(user, cat, [])).filter((i) => i !== 'n5')).toHaveLength(2);
		expect(ids(forYou(user, cat, []))).toContain('n5');
	});

	it('cold start gives a tier-A fallback by popularity then id, excluding watched and mature', () => {
		const cold = { events: [row('w1', { rating: 9, watched: true })] };
		const cat = [
			c('w1', { popularity: 99 }),
			c('b', { popularity: 5 }),
			c('a', { popularity: 5 }),
			c('p', { popularity: 9 }),
			c('m', { popularity: 50, mature: true }),
			c('x', { popularity: 50, tier: 'C' }),
			c('y', { popularity: 50, tier: 'B' })
		];
		const out = forYou(cold, cat, []);
		expect(ids(out)).toEqual(['p', 'a', 'b']);
		expect(out.every((r) => r.reason.length > 0)).toBe(true);
	});

	it('is deterministic with ties broken by id', () => {
		const cat = [...base, c('n2', { genres: ['g1'] }), c('n1', { genres: ['g1'] })];
		const a = forYou(user, cat, []);
		expect(ids(a)).toEqual(['n1', 'n2']);
		expect(forYou(user, [...cat].reverse(), [])).toEqual(a);
	});

	it('respects the limit', () => {
		const cat = [...base, c('n1', { genres: ['g1'] }), c('n2', { genres: ['g1'] })];
		expect(forYou(user, cat, [], { limit: 1 })).toHaveLength(1);
	});
});

describe('forYou library duplicates', () => {
	it('never returns a film that is already rated, favorited or on the watchlist', () => {
		const events = [
			...seen,
			row('r1', { rating: 9 }),
			row('f1', { favorite: true }),
			row('l1', { watchlist: true })
		];
		const cat = [
			...base,
			c('r1', { genres: ['g1'] }),
			c('f1', { genres: ['g1'] }),
			c('l1', { genres: ['g1'] }),
			c('n1', { genres: ['g1'] })
		];
		expect(ids(forYou({ events }, cat, []))).toEqual(['n1']);
	});

	it('names a favourited director when only the director matches', () => {
		const events = [
			row('w1', { favorite: true }),
			row('w2', { rating: 8 }),
			row('w3', { rating: 8 })
		];
		const cat = [
			c('w1', { genres: ['g1'], directors: ['Dee'], title: 'Alpha' }),
			c('w2', { genres: ['g1'] }),
			c('w3', { genres: ['g1'] }),
			c('n1', { genres: ['g9'], directors: ['Dee'] })
		];
		expect(forYou({ events }, cat, [])[0].reason).toBe(
			'More from Dee, because you favorited Alpha'
		);
	});
});
