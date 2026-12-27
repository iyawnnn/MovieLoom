import { describe, expect, it } from 'vitest';
import { parseQuery, type Filter } from '../../src/lib/server/reco/parse';

const base = { before: null, after: null, exclude: [] };
// `query` (the viewer's description, for ranking by meaning) is covered in tests/reco/query.test.ts.
const plain = (...a: Parameters<typeof parseQuery>) => {
	const f = { ...parseQuery(...a) };
	delete f.query;
	return f;
};

describe('parseQuery (cases from the lab no-AI run)', () => {
	it.each([
		['Recommend some Filipino horror movies.', { genres: ['horror'], origin: 'PH' }],
		['Ano ang magandang pelikulang Pilipino na nakakaiyak?', { genres: ['drama'], origin: 'PH' }],
		[
			'Gusto ko ng romantic na Pinoy movie, yung kilig talaga.',
			{ genres: ['romance'], origin: 'PH' }
		],
		['Pinoy horror movies please', { genres: ['horror'], origin: 'PH' }],
		['Anything by Lino Brocka?', { genres: [], origin: null }],
		['Gusto ko ng nakakatakot na pelikulang Pinoy', { genres: ['horror'], origin: 'PH' }],
		['funny foreign movie', { genres: ['comedy'], origin: 'INTL' }]
	])('%s', (text, expected) => {
		expect(plain(text)).toEqual({ ...base, ...expected });
	});

	it('reads a decade as an exclusive year window', () => {
		expect(plain('Recommend Thai musical movies from the 1960s.')).toEqual({
			...base,
			genres: ['musical'],
			origin: null,
			countries: ['Thailand'],
			after: 1959,
			before: 1970
		});
	});

	it('ignores a bare year without the decade s', () => {
		expect(parseQuery('horror from 1982')).toMatchObject({ before: null, after: null });
	});

	it('does not match inside longer words', () => {
		expect(parseQuery('a dramatic evening').genres).toEqual([]);
	});
});

describe('parseQuery follow-ups', () => {
	const prev: Filter = {
		genres: ['horror'],
		origin: 'PH',
		before: null,
		after: null,
		exclude: ['f2'],
		lastYears: [2016, 2009, 2004]
	};

	it('"older" keeps the topic and caps the date at the oldest year already shown', () => {
		expect(plain('May mas luma pa ba?', prev)).toEqual({
			...prev,
			before: 2004,
			lastYears: undefined
		});
	});
	it('"newer" sets a lower bound at the newest year shown', () => {
		expect(parseQuery('anything more recent?', prev)).toMatchObject({
			genres: ['horror'],
			after: 2016,
			before: null
		});
	});
	it('"older" without a previous result changes nothing', () => {
		expect(parseQuery('mas luma', { ...prev, lastYears: [] }).before).toBeNull();
	});
	it('a new genre resets carried-over date filters but keeps origin and exclusions', () => {
		const q = parseQuery('Ngayon naman, something funny na Pinoy.', { ...prev, before: 2004 });
		expect(q).toMatchObject({
			genres: ['comedy'],
			origin: 'PH',
			before: null,
			after: null,
			exclude: ['f2']
		});
	});
	it('a new origin word overrides the previous origin', () => {
		expect(parseQuery('foreign ones', prev).origin).toBe('INTL');
	});
});

describe('parseQuery constraints', () => {
	const thisYear = new Date().getFullYear();
	it('reads recency, runtime caps, nationality and exclusions', () => {
		expect(parseQuery('Recent romantic comedies')).toMatchObject({ after: thisYear - 9 });
		expect(parseQuery('a funny movie under 100 minutes')).toMatchObject({
			genres: ['comedy'],
			maxRuntime: 100
		});
		expect(parseQuery('a movie shorter than 2 hours').maxRuntime).toBe(120);
		expect(parseQuery('Korean thrillers')).toMatchObject({
			genres: ['thriller'],
			countries: ['South Korea']
		});
		const f = parseQuery('Something scary but without supernatural elements');
		expect(f.genres).toEqual(['horror']);
		expect(f.excludeGenres).toEqual(['supernatural']);
		expect(f.themes ?? []).not.toContain('supernatural');
	});
	it('resolves "shorter" and "newer" against the previous answer', () => {
		expect(
			parseQuery('suggest something shorter', { lastRuntimes: [140, 110, 96] }).maxRuntime
		).toBe(95);
		expect(parseQuery('newer please', { lastYears: [1999, 2004] }).after).toBe(2004);
		// Taglish filler is not a description of its own to search for.
		const tl = parseQuery('yung mas bago naman', { lastYears: [1999, 2004], genres: ['comedy'] });
		expect(tl).toMatchObject({ after: 2004, genres: ['comedy'] });
		expect(tl.query).toBeUndefined();
	});
	it('does not read "no" in other contexts as an exclusion', () => {
		expect(parseQuery('I have no idea what to watch').excludeGenres).toBeUndefined();
	});
});
