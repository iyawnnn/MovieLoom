import { describe, expect, it } from 'vitest';
import {
	affinities,
	buildProfile,
	chooseShelves,
	coldStart,
	contentScore,
	diversify,
	explicitCount,
	scoreCandidates,
	seeded,
	weightOf,
	type Candidate,
	type Facts,
	type Interaction
} from '../../src/lib/server/personal/model';

const NOW = new Date('2026-06-01T00:00:00Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);
const film = (id: string, genres: string[], extra: Partial<Candidate> = {}): Candidate => ({
	id,
	genres,
	year: 2010,
	lang: 'en',
	directors: [],
	quality: 0.6,
	...extra
});

describe('weights', () => {
	it('explicit signals outweigh casual ones, and a dislike is negative', () => {
		const w = (kind: Interaction['kind'], value?: number) =>
			weightOf({ filmId: 'a', kind, value, at: NOW }, NOW);
		expect(w('favorite')).toBeGreaterThan(w('watched'));
		expect(w('like')).toBeGreaterThan(w('view', 3));
		expect(w('dislike')).toBeLessThan(0);
		expect(w('rating', 10)).toBeGreaterThan(0);
		expect(w('rating', 2)).toBeLessThan(0);
		expect(Math.abs(w('rating', 5.5))).toBeLessThan(0.001);
	});
	it('fades with age, faster for browsing than for taste', () => {
		const at = daysAgo(60);
		const view =
			weightOf({ filmId: 'a', kind: 'view', at }, NOW) /
			weightOf({ filmId: 'a', kind: 'view', at: NOW }, NOW);
		const fav =
			weightOf({ filmId: 'a', kind: 'favorite', at }, NOW) /
			weightOf({ filmId: 'a', kind: 'favorite', at: NOW }, NOW);
		expect(view).toBeLessThan(0.2);
		expect(fav).toBeGreaterThan(0.85);
	});
	it('ignores interactions from before a reset, and counts distinct explicit films', () => {
		const list: Interaction[] = [
			{ filmId: 'a', kind: 'favorite', at: daysAgo(10) },
			{ filmId: 'b', kind: 'like', at: daysAgo(1) },
			{ filmId: 'b', kind: 'watched', at: daysAgo(1) },
			{ filmId: 'c', kind: 'view', at: daysAgo(1) }
		];
		const reset = daysAgo(5);
		expect([...affinities(list, NOW, reset).keys()].sort()).toEqual(['b', 'c']);
		expect(explicitCount(list)).toBe(2);
		expect(explicitCount(list, reset)).toBe(1);
	});
});

describe('profile and scoring', () => {
	const facts = new Map<string, Facts>([
		['t1', film('t1', ['thriller'])],
		['t2', film('t2', ['thriller', 'mystery'])],
		['h1', film('h1', ['horror'])]
	]);
	const aff = new Map([
		['t1', 6],
		['t2', 4],
		['h1', -5]
	]);
	const profile = buildProfile(aff, facts);
	it('scores what the viewer likes above what they rejected', () => {
		expect(contentScore(profile, film('x', ['thriller']))).toBeGreaterThan(0.3);
		expect(contentScore(profile, film('y', ['horror']))).toBeLessThan(0);
		expect(contentScore(new Map(), film('z', ['thriller']))).toBe(0);
	});
	it('does not depend on the order interactions arrive in', () => {
		const reversed = new Map([...aff].reverse());
		expect([...buildProfile(reversed, facts)].sort()).toEqual([...profile].sort());
	});
	it('ranks a close, well-rated film first and pushes down one near rejected films', () => {
		const ranked = scoreCandidates(profile, [
			film('good', ['thriller'], { quality: 0.8 }),
			film('weak', ['thriller'], { quality: 0.3 }),
			film('near-reject', ['thriller'], { quality: 0.8, rejected: 1 })
		]);
		expect(ranked[0].c.id).toBe('good');
		const score = (id: string) => ranked.find((s) => s.c.id === id)!.score;
		expect(score('near-reject')).toBeLessThan(score('good') - 0.3);
	});
});

describe('diversity, exploration and cold start', () => {
	const many = [
		...Array.from({ length: 8 }, (_, i) =>
			film(`t${i}`, ['thriller'], { quality: 0.9 - i * 0.01 })
		),
		film('c1', ['comedy'], { quality: 0.7 }),
		film('d1', ['drama'], { quality: 0.72 })
	];
	const profile = buildProfile(new Map([['a', 8]]), new Map([['a', film('a', ['thriller'])]]));
	it('does not return one genre, and keeps slots for well-rated films outside the profile', () => {
		const out = diversify(scoreCandidates(profile, many), 5, { profile, explore: 2 });
		expect(out).toHaveLength(5);
		expect(out.filter((s) => s.why === 'explore').length).toBe(2);
		expect(new Set(out.map((s) => s.c.genres[0])).size).toBeGreaterThan(1);
	});
	it('starts a new viewer from quality, spread across genres', () => {
		const out = coldStart(many, 4);
		expect(out.every((s) => s.why === 'popular')).toBe(true);
		expect(new Set(out.map((s) => s.c.genres[0])).size).toBeGreaterThanOrEqual(3);
	});
});

describe('which shelves show', () => {
	const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
	const affinity = { a: ['genre:thriller'], b: ['genre:comedy'], c: ['genre:horror'] };
	it('shows only some shelves, rotating by day', () => {
		const day1 = chooseShelves(ids, affinity, null, '2026-06-01', 3);
		const day2 = chooseShelves(ids, affinity, null, '2026-06-02', 3);
		expect(day1).toHaveLength(3);
		expect(day1).toEqual(chooseShelves(ids, affinity, null, '2026-06-01', 3));
		expect(day2).not.toEqual(day1);
	});
	it('puts the shelves a viewer leans toward first', () => {
		const profile = new Map([['genre:horror', 9]]);
		for (const day of ['2026-06-01', '2026-06-02', '2026-06-03'])
			expect(chooseShelves(ids, affinity, profile, day, 3)).toContain('c');
	});
	it('seeded() is stable and spreads', () => {
		expect(seeded('x')).toBe(seeded('x'));
		expect(seeded('x')).not.toBe(seeded('y'));
	});
});
