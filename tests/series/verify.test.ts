import { describe, expect, it } from 'vitest';
import {
	verifySeries,
	type SeriesFilm,
	type SeriesResult
} from '../../src/lib/server/series/verify';

const f = (
	qid: string,
	releaseDate: string,
	ordinal: number | null,
	over: Partial<SeriesFilm> = {}
): SeriesFilm => ({
	qid,
	releaseDate,
	hasSeriesLink: true,
	ordinal,
	isShortOrSpecial: false,
	...over
});

const reasonOf = (r: SeriesResult) => (r.verified ? '' : r.reason);

const agreeing = [f('Q1', '2001-11-16', 1), f('Q2', '2002-11-15', 2), f('Q3', '2004-06-04', 3)];

describe('verifySeries', () => {
	it('verifies a series whose ordinals agree with release order', () => {
		// Input shuffled to prove steps come back in viewing order.
		const r = verifySeries([agreeing[2], agreeing[0], agreeing[1]]);
		expect(r).toEqual({
			verified: true,
			steps: [
				{ film: 'Q1', ordinal: 1, source: 'wikidata' },
				{ film: 'Q2', ordinal: 2, source: 'wikidata' },
				{ film: 'Q3', ordinal: 3, source: 'wikidata' }
			]
		});
	});

	it('rejects an ordinal that conflicts with release order and lists films by year without numbers', () => {
		const r = verifySeries([
			f('Q1', '2008-05-02', 2),
			f('Q2', '2010-05-07', 1),
			f('Q3', '2012-05-04', 3)
		]);
		expect(r.verified).toBe(false);
		if (r.verified) return;
		expect(r.reason).toMatch(/release/i);
		expect(r.films).toEqual([
			{ film: 'Q1', year: 2008 },
			{ film: 'Q2', year: 2010 },
			{ film: 'Q3', year: 2012 }
		]);
		expect(JSON.stringify(r.films)).not.toMatch(/ordinal/);
	});

	it('rejects missing ordinals', () => {
		const r = verifySeries([f('Q1', '1977-05-25', null), f('Q2', '1980-05-21', null)]);
		expect(reasonOf(r)).toMatch(/ordinal/i);
	});

	it('rejects a member without a P179 series link', () => {
		const r = verifySeries([agreeing[0], { ...agreeing[1], hasSeriesLink: false }]);
		expect(reasonOf(r)).toMatch(/series/i);
	});

	it('rejects a gap in the numbering', () => {
		const r = verifySeries([agreeing[0], f('Q3', '2004-06-04', 3)]);
		expect(reasonOf(r)).toMatch(/gap/i);
	});

	it('rejects duplicate ordinals', () => {
		const r = verifySeries([f('Q1', '2001-01-01', 1), f('Q2', '2002-01-01', 1)]);
		expect(r.verified).toBe(false);
	});

	it('excludes shorts and specials, even when they lack ordinals', () => {
		const r = verifySeries([
			agreeing[0],
			f('QS', '2001-12-01', null, { isShortOrSpecial: true, hasSeriesLink: false }),
			agreeing[1]
		]);
		expect(r.verified && r.steps.map((s) => s.film)).toEqual(['Q1', 'Q2']);
	});

	it('is unverified when there are no feature films', () => {
		expect(verifySeries([f('QS', '2001-01-01', 1, { isShortOrSpecial: true })]).verified).toBe(
			false
		);
	});

	it('accepts a curated override with a source and can include shorts', () => {
		const films = [
			f('Q1', '2008-05-02', 2),
			f('Q2', '2010-05-07', 1),
			f('QS', '2011-01-01', null, { isShortOrSpecial: true })
		];
		const r = verifySeries(films, [
			{ film: 'Q2', ordinal: 1, source: 'https://example.org/order' },
			{ film: 'QS', ordinal: 2, source: 'https://example.org/order' },
			{ film: 'Q1', ordinal: 3, source: 'https://example.org/order' }
		]);
		expect(r).toEqual({
			verified: true,
			steps: [
				{ film: 'Q2', ordinal: 1, source: 'https://example.org/order' },
				{ film: 'QS', ordinal: 2, source: 'https://example.org/order' },
				{ film: 'Q1', ordinal: 3, source: 'https://example.org/order' }
			]
		});
	});

	it('rejects an override step without a source URL', () => {
		const r = verifySeries(agreeing, [
			{ film: 'Q1', ordinal: 1, source: 'https://example.org/order' },
			{ film: 'Q2', ordinal: 2, source: '' }
		]);
		expect(reasonOf(r)).toMatch(/source/i);
	});

	it('rejects an override with a non-http source or an unknown film', () => {
		expect(verifySeries(agreeing, [{ film: 'Q1', ordinal: 1, source: 'trust me' }]).verified).toBe(
			false
		);
		expect(
			verifySeries(agreeing, [{ film: 'QX', ordinal: 1, source: 'https://example.org/o' }]).verified
		).toBe(false);
	});

	it('rejects an override whose numbering has a gap', () => {
		const r = verifySeries(agreeing, [
			{ film: 'Q1', ordinal: 1, source: 'https://example.org/o' },
			{ film: 'Q2', ordinal: 3, source: 'https://example.org/o' }
		]);
		expect(r.verified).toBe(false);
	});
});
