import { describe, expect, it } from 'vitest';
import { newTopicOnly, parseQuery, sanitizeFilter } from '../../src/lib/server/reco/parse';

const ASK = 'recommend horror movies without ghosts, demons, or supernatural elements';

describe('explicit exclusions are hard constraints, never positive ones', () => {
	it('reads a list of exclusions after "without"', () => {
		const f = parseQuery(ASK);
		expect(f.genres).toEqual(['horror']);
		expect(f.excludeGenres).toContain('supernatural');
		// the bug: "supernatural" was read as something the viewer wants
		expect(f.themes ?? []).not.toContain('supernatural');
	});
	it('does not turn an excluded word into a wanted genre', () => {
		const f = parseQuery('thrillers but no horror, no gore');
		expect(f.genres).toEqual(['thriller']);
		expect(f.excludeGenres).toContain('horror');
	});
	it('a follow-up keeps earlier exclusions, a new topic drops them', () => {
		const first = parseQuery(ASK);
		expect(parseQuery('something shorter', first).excludeGenres).toContain('supernatural');
		expect(parseQuery('actually show me comedies', first).excludeGenres ?? []).toEqual([]);
	});
});

describe('follow-ups, counts and the client-supplied intent', () => {
	it('"more" keeps the topic and the exclusions; "five more" carries a count', () => {
		const first = parseQuery(ASK);
		const more = parseQuery('more', first);
		expect(more).toMatchObject({ more: true, genres: ['horror'] });
		expect(more.excludeGenres).toContain('supernatural');
		expect(parseQuery('give me five more', first)).toMatchObject({ more: true, count: 5 });
	});
	it('a second "more" still has the topic because the intent is carried, not re-read', () => {
		const second = parseQuery('more', parseQuery(ASK));
		const third = parseQuery('more', second);
		expect(third.genres).toEqual(['horror']);
		expect(third.excludeGenres).toContain('supernatural');
	});
	it('"less scary" drops horror and rules out frights instead of asking for more', () => {
		const f = parseQuery('something less scary', parseQuery('horror movies'));
		expect(f.milder).toBe(true);
		expect(f.genres).not.toContain('horror');
		expect(f.excludeGenres).toContain('horror');
	});
	it('"not too scary" is an intensity, not a ruled-out word that erases the request', () => {
		const f = parseQuery('a thriller that is not too scary');
		expect(f.genres).toEqual(['thriller']);
	});
	it('a title that starts with a cue word is a title', () => {
		const f = parseQuery('movies like No Country for Old Men');
		expect(f.excludeGenres ?? []).toEqual([]);
		expect(f.excludeTerms ?? []).toEqual([]);
	});
	it('"surprise me" opens the genre but keeps what was ruled out', () => {
		const f = parseQuery('surprise me', parseQuery(ASK));
		expect(f.surprise).toBe(true);
		expect(f.genres).toEqual([]);
		expect(f.excludeGenres).toContain('supernatural');
	});
	it('reads Batman as a title and series term to leave out', () => {
		expect(parseQuery('Christopher Nolan movies excluding Batman').excludeTerms).toEqual([
			'batman'
		]);
	});
	it('a different-movie request only changes the subject', () => {
		expect(newTopicOnly("Let's discuss a different movie")).toBe(true);
		expect(newTopicOnly('a different horror movie from the 90s')).toBe(false);
		expect(parseQuery('start over', parseQuery(ASK)).excludeGenres).toBeUndefined();
	});
	it('sanitizeFilter keeps known values and drops anything else, so nothing reaches SQL unchecked', () => {
		const f = sanitizeFilter({
			genres: ['horror', "x'; drop table films;--"],
			excludeGenres: ['supernatural', 42],
			countries: ['South Korea', "Japan'); drop"],
			origin: 'MARS',
			before: 1800,
			after: 1999,
			maxRuntime: 120,
			anchor: 'Shutter Island',
			extra: 'ignored'
		});
		expect(f).toEqual({
			genres: ['horror'],
			excludeGenres: ['supernatural'],
			countries: ['South Korea'],
			after: 1999,
			maxRuntime: 120,
			anchor: 'Shutter Island'
		});
		expect(sanitizeFilter('nope')).toEqual({});
		expect(sanitizeFilter({ excludeTerms: ['batman', '<script>'] }).excludeTerms).toEqual([
			'batman'
		]);
	});
});

describe('era, length and language words', () => {
	it('reads "90s", "the 80s" and "90\'s" as decades', () => {
		expect(parseQuery('90s comedies')).toMatchObject({ after: 1989, before: 2000 });
		expect(parseQuery('scary movies from the 80s')).toMatchObject({ after: 1979, before: 1990 });
		expect(parseQuery("movies from the 90's")).toMatchObject({ after: 1989, before: 2000 });
		expect(parseQuery('2000s action')).toMatchObject({ after: 1999, before: 2010 });
	});
	it('reads number words for hours', () => {
		expect(parseQuery('action movies under two hours').maxRuntime).toBe(120);
		expect(parseQuery('under 2 hours').maxRuntime).toBe(120);
	});
	it('reads "old" and "classic" as an era only when they describe what is wanted', () => {
		expect(parseQuery('old romantic comedies').before).toBe(1990);
		expect(parseQuery('classic horror films').before).toBe(1990);
		expect(parseQuery('Old').before).toBeNull();
		expect(parseQuery('movies like Old').before).toBeNull();
	});
	it('keeps a spoken language apart from a country', () => {
		const f = parseQuery('Spanish language thrillers');
		expect(f.languages).toEqual(['Spanish']);
		expect(f.countries).toBeUndefined();
		expect(parseQuery('Spanish thrillers').countries).toEqual(['Spain']);
		expect(sanitizeFilter({ languages: ['Spanish', "x'; drop"] })).toEqual({
			languages: ['Spanish']
		});
	});
});

describe('reviewer findings', () => {
	it('"under 10" for kids is an age, not ten minutes', () => {
		expect(parseQuery('family movies for kids under 10').maxRuntime).toBeUndefined();
		expect(parseQuery('movies under 90 minutes').maxRuntime).toBe(90);
	});
	it('"less scary" after a thriller request keeps the thriller', () => {
		const first = parseQuery('thrillers');
		const next = parseQuery('something less scary', first);
		expect(next.genres).toEqual(['thriller']);
		expect(next.excludeGenres).toContain('horror');
	});
	it('"isn\'t about aliens or robots" rules both out and never asks for them', () => {
		const f = parseQuery("sci-fi that isn't about aliens or robots");
		expect(f.genres).toEqual(['science fiction']);
		expect(f.excludeGenres).toEqual(expect.arrayContaining(['aliens', 'robots']));
	});
});

describe('held-out review findings', () => {
	it('"not about World War 2" rules out that war, not the war genre', () => {
		const f = parseQuery('war movies that are not about World War 2');
		expect(f.genres).toEqual(['war']);
		expect(f.excludeGenres).toEqual(['wwtwo']);
		expect(f.excludeTerms).toBeUndefined();
	});
	it('"not slapstick or parody" is a verified exclusion, not a title word', () => {
		const f = parseQuery('something funny but not slapstick or parody');
		expect(f.genres).toEqual(['comedy']);
		expect(f.excludeGenres).toEqual(['parody']);
	});
});
