import { describe, expect, it } from 'vitest';
import {
	buildIdf,
	describeLink,
	genreWords,
	rankSimilar,
	similarity,
	type Traits
} from '../../src/lib/server/reco/similar';

const t = (id: string, genres: string[], over: Partial<Traits> = {}): Traits => ({
	id,
	year: 2010,
	genres,
	directors: [],
	cast: [],
	seriesIds: [],
	...over
});

describe('genreWords', () => {
	it('splits labels into comparable words', () => {
		expect(genreWords('psychological thriller film')).toEqual(['psychological', 'thriller']);
		expect(genreWords('romantic comedy film')).toEqual(['romance', 'comedy']);
		expect(genreWords('science fiction film')).toEqual(['science fiction']);
		expect(genreWords('LGBTQ-related film')).toEqual(['lgbtq']);
		expect(genreWords('neo-noir')).toEqual(['neo', 'noir']);
	});
});

describe('rankSimilar', () => {
	const anchor = t('A', ['psychological thriller', 'mystery film', 'drama film']);
	const pool = [
		t('thriller', ['thriller film', 'mystery film', 'drama film']),
		t('psych', ['psychological thriller', 'drama film']),
		t('drama', ['drama film']),
		t('comedy', ['comedy film']),
		t('romcom', ['romantic comedy film', 'drama film']),
		...Array.from({ length: 30 }, (_, i) => t(`d${i}`, ['drama film']))
	];

	it('ranks the films that share the rarest traits first, and drops unrelated ones', () => {
		const ids = rankSimilar(anchor, pool).map((r) => r.id);
		expect(ids.slice(0, 2).sort()).toEqual(['psych', 'thriller']);
		expect(ids).not.toContain('comedy');
		expect(ids.indexOf('thriller')).toBeLessThan(ids.indexOf('d0'));
	});

	it('weights a rare shared word above a common one', () => {
		const idf = buildIdf([anchor, ...pool]);
		expect(idf('psychological')).toBeGreaterThan(idf('drama'));
	});

	it('a shared director or franchise is a verified link even with no genre in common', () => {
		const a = t('A', ['thriller film'], { directors: ['D1'], seriesIds: ['S1'] });
		const r = rankSimilar(a, [
			t('same-dir', ['comedy film'], { directors: ['D1'] }),
			t('same-series', ['comedy film'], { seriesIds: ['S1'] }),
			t('none', ['comedy film'])
		]);
		expect(r.map((x) => x.id)).toEqual(['same-series', 'same-dir']);
	});

	it('never returns the anchor and honours the limit', () => {
		const r = rankSimilar(anchor, [anchor, ...pool], { limit: 3 });
		expect(r).toHaveLength(3);
		expect(r.map((x) => x.id)).not.toContain('A');
	});

	it('a film with no genres and no other link cannot be a recommendation', () => {
		expect(rankSimilar(anchor, [t('bare', [])])).toEqual([]);
	});

	it('explains a match only with facts both films carry', () => {
		const idf = buildIdf([anchor, ...pool]);
		const s = similarity(anchor, pool[1], idf);
		expect(describeLink(s)).toBe('psychological thriller, drama');
	});
});
