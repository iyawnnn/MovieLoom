import { describe, expect, it } from 'vitest';
import { interestFacets } from '../../src/lib/server/personal/interests';

describe('interestFacets', () => {
	it('turns an intent into theme names only', () => {
		expect(
			interestFacets({ genres: ['Horror', 'thriller'], concepts: ['mind_bending'], origin: 'PH' })
		).toEqual(['genre:horror', 'genre:thriller', 'concept:mind_bending', 'origin:ph']);
	});
	it('has nothing from an empty or missing intent, and never more than six', () => {
		expect(interestFacets(null)).toEqual([]);
		expect(interestFacets({})).toEqual([]);
		const many = interestFacets({ genres: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] });
		expect(many).toHaveLength(6);
	});
	it('carries no free text: every facet matches the stored shape', () => {
		for (const f of interestFacets({ genres: ['horror'], concepts: ['romcom'], origin: 'PH' }))
			expect(f).toMatch(/^(genre|concept|origin):[a-z0-9 _-]{1,40}$/);
	});
});
