import { describe, expect, it } from 'vitest';
import { parseQuery, type Filter } from '../../src/lib/server/reco/parse';

const base = { before: null, after: null, exclude: [] };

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
		expect(parseQuery(text)).toEqual({ ...base, ...expected });
	});

	it('reads a decade as an exclusive year window', () => {
		expect(parseQuery('Recommend Thai musical movies from the 1960s.')).toEqual({
			...base,
			genres: ['musical'],
			origin: null,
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
		expect(parseQuery('May mas luma pa ba?', prev)).toEqual({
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
