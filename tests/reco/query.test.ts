import { describe, expect, it } from 'vitest';
import { extractExclusions } from '../../src/lib/server/reco/exclusions';
import { parseQuery, sanitizeFilter } from '../../src/lib/server/reco/parse';

describe('whole names and limits', () => {
	it('keeps a person as one name, never as loose words', () => {
		const e = extractExclusions('romcom without Hugh Grant or Sandra Bullock please');
		expect(e.terms).toEqual(expect.arrayContaining(['hugh grant', 'sandra bullock']));
		expect(e.terms).not.toContain('hugh');
		expect(e.rest).toBe('romcom please');
	});
	it('reads "don\'t star X" as an exclusion', () => {
		expect(extractExclusions("crime dramas that don't star Leonardo DiCaprio").terms).toContain(
			'leonardo dicaprio'
		);
	});
	it('reads a limit as a limit, not as an excluded word', () => {
		const f = parseQuery('cozy small town movie, nothing longer than 100 minutes');
		expect(f.maxRuntime).toBe(100);
		expect(f.excludeTerms).toBeUndefined();
	});
	it('reads before/after a year as a bound', () => {
		expect(parseQuery('good films released before 1960')).toMatchObject({
			before: 1960,
			after: null
		});
		expect(parseQuery('thrillers after 1990')).toMatchObject({ after: 1990, before: null });
	});
});

describe('description carried through follow-ups', () => {
	const first = parseQuery('cozy small town heartwarming story, nothing longer than 100 minutes');
	it('keeps the description, without the limit text', () => {
		expect(first.query).toBe('cozy small town heartwarming story');
	});
	it('a short follow-up adds to it; "more" keeps it; a new topic drops it', () => {
		expect(parseQuery('something darker', first).query).toContain('cozy small town');
		expect(parseQuery('something darker', first).query).toContain('darker');
		expect(parseQuery('more', first).query).toBe(first.query);
		expect(parseQuery('slasher horror movies', first).query).toBeUndefined();
	});
	it('survives the round trip through the client', () => {
		expect(sanitizeFilter({ query: first.query }).query).toBe(first.query);
		expect(sanitizeFilter({ query: 'x<script>' }).query).toBeUndefined();
	});
});
