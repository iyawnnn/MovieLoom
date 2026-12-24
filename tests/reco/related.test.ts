import { describe, expect, it } from 'vitest';
import { buildRelated, type RelFilm } from '../../src/lib/server/reco/related';

const f = (id: string, o: Partial<RelFilm> = {}): RelFilm => ({
	id,
	tier: 'A',
	mature: false,
	year: 2000,
	genres: [],
	directors: [],
	cast: [],
	seriesIds: [],
	...o
});

describe('buildRelated', () => {
	it('relates films sharing a director, both directions, source wikidata', () => {
		const out = buildRelated([
			f('f1', { directors: ['d1'] }),
			f('f2', { directors: ['d1'] }),
			f('f3')
		]);
		expect(out.filter((e) => e.filmId === 'f1').map((e) => [e.relatedId, e.source])).toEqual([
			['f2', 'wikidata']
		]);
		expect(out.some((e) => e.filmId === 'f2' && e.relatedId === 'f1')).toBe(true);
		expect(out.some((e) => e.filmId === 'f3' || e.relatedId === 'f3')).toBe(false);
	});

	it('never relates a film to itself', () => {
		const out = buildRelated([f('f1', { directors: ['d1'] })], { f1: ['f1'] });
		expect(out).toEqual([]);
	});

	it('never uses tier C as source or target, including via trakt', () => {
		const films = [f('f1', { directors: ['d1'] }), f('f2', { directors: ['d1'], tier: 'C' })];
		expect(buildRelated(films, { f1: ['f2'], f2: ['f1'] })).toEqual([]);
	});

	it('scores director above shared genres and series above director; genres use Jaccard', () => {
		const films = [
			f('f1', { directors: ['d1'], genres: ['g1', 'g2'], seriesIds: ['s1'] }),
			f('f2', { seriesIds: ['s1'] }),
			f('f3', { directors: ['d1'] }),
			f('f4', { genres: ['g1', 'g2'] }),
			f('f5', { genres: ['g1', 'g3'] })
		];
		const ids = buildRelated(films)
			.filter((e) => e.filmId === 'f1')
			.map((e) => e.relatedId);
		expect(ids).toEqual(['f2', 'f3', 'f4', 'f5']);
	});

	it('keeps trakt as a separate source and ignores unknown ids', () => {
		const out = buildRelated([f('f1'), f('f2')], { f1: ['f2', 'zz'] });
		expect(out).toEqual([{ filmId: 'f1', relatedId: 'f2', source: 'trakt', score: 1 }]);
	});

	it('caps per film and sorts by score then id', () => {
		const films = [f('f1', { directors: ['d'] })];
		for (let i = 2; i <= 6; i++) films.push(f(`f${i}`, { directors: ['d'] }));
		const out = buildRelated(films, undefined, 3).filter((e) => e.filmId === 'f1');
		expect(out.map((e) => e.relatedId)).toEqual(['f2', 'f3', 'f4']);
	});

	it('keeps default-visible matches even when stronger unrated edges fill the cap', () => {
		const films = [
			f('anchor', { directors: ['d'], genres: ['g'] }),
			f('visible', { genres: ['g'] }),
			f('unrated', { directors: ['d'], tier: 'B' }),
			f('mature', { directors: ['d'], mature: true })
		];
		const out = buildRelated(films, undefined, 2).filter((e) => e.filmId === 'anchor');
		expect(out.map((e) => e.relatedId)).toEqual(['mature', 'visible']);
	});

	it('is deterministic', () => {
		const films = [
			f('f2', { genres: ['g'] }),
			f('f1', { genres: ['g'] }),
			f('f3', { genres: ['g'] })
		];
		expect(buildRelated(films, { f1: ['f3'] })).toEqual(
			buildRelated([...films].reverse(), { f1: ['f3'] })
		);
	});
});
