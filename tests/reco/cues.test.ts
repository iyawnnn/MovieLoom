import { describe, expect, it } from 'vitest';
import { editDistance, titleRequest, typoOf } from '../../src/lib/server/reco/cues';
import { parseQuery } from '../../src/lib/server/reco/parse';

// The film names below are evaluation inputs for the parser; nothing here is a recommendation or catalog data.
describe('titleRequest', () => {
	it.each([
		['I want movies like Shutter Island, what do you recommend?', 'Shutter Island'],
		['movies similar to Interstellar please', 'Interstellar'],
		['Gusto ko ng movie na parang Interstellar po', 'Interstellar'],
		['pelikulang tulad ng Heneral Luna, ano suggest mo?', 'Heneral Luna'],
		['If I liked Inception what else should I watch', 'Inception what else should I watch'],
		['something like "Parasite" but older', 'Parasite'],
		['simlar to inceptoin', 'inceptoin'],
		['moveis like Avengers Endgame', 'Avengers Endgame']
	])('%s -> %s', (text, query) => {
		const r = titleRequest(text);
		expect(r.query).toBe(query);
		expect(r.similar).toBe(true);
	});

	it('offers a shorter reading when a clause word follows the title', () => {
		const r = titleRequest('movies like Avengers Endgame what should I watch');
		expect(r.variants).toContain('Avengers Endgame');
		expect(r.variants[0]).toBe('Avengers Endgame what should I watch');
	});

	it('drops trailing filler words', () => {
		expect(titleRequest('parang Shutter Island po').query).toBe('Shutter Island');
		expect(titleRequest('movies like Shutter Island please').query).toBe('Shutter Island');
	});

	it('is not a title request for plain genre talk', () => {
		for (const t of ['I like scary movies', 'a funny movie', 'ano magandang horror na pinoy']) {
			expect(titleRequest(t)).toMatchObject({ query: t, similar: false });
		}
	});

	it('a quoted span is the title and a cue is optional', () => {
		expect(titleRequest('tell me about "Shutter Island"')).toMatchObject({
			query: 'Shutter Island',
			similar: false
		});
	});
});

describe('typo tolerance', () => {
	it('allows one edit on a long enough word with the same first letter', () => {
		expect(typoOf('horor', 'horror')).toBe(true);
		expect(typoOf('comdey', 'comedy')).toBe(true);
		expect(typoOf('thirller', 'thriller')).toBe(true);
	});
	it('refuses look-alike common words', () => {
		expect(typoOf('prime', 'crime')).toBe(false);
		expect(typoOf('night', 'fight')).toBe(false);
		expect(typoOf('light', 'fight')).toBe(false);
	});
	it('counts a swap as one edit', () => expect(editDistance('ab', 'ba', 1)).toBe(1));
});

describe('parseQuery: misspelling, mood and subgenre words', () => {
	it.each([
		['recommend me a horor movie', ['horror']],
		['somethign funny, a comdey', ['comedy']],
		['a psychological thriller with a twist', ['thriller']],
		['romantic comedy', ['comedy', 'romance']],
		['rom-com for tonight', ['comedy', 'romance']],
		['gusto ko ng nakakakilig na romcom', ['comedy', 'romance']],
		['sci-fi movie about space', ['science fiction']],
		['marvel superhero films', ['superhero']]
	])('%s -> %j', (text, genres) => {
		expect(parseQuery(text).genres.sort()).toEqual([...genres].sort());
	});
	it('does not read ordinary words as genres', () => {
		expect(parseQuery('amazon prime night movie').genres).toEqual([]);
	});
	it('keeps mood words as ranking themes, not filters', () => {
		expect(parseQuery('a psychological thriller').themes).toEqual(['psychological']);
		expect(parseQuery('a thriller').themes).toBeUndefined();
	});
});
