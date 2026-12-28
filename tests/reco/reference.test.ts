import { describe, expect, it } from 'vitest';
import { likelyTitle, titleSpans } from '../../src/lib/server/reco/reference';
import { plainTheme, themeTerms } from '../../src/lib/server/reco/themes';
import { parseQuery, refines, sanitizeFilter } from '../../src/lib/server/reco/parse';
import { readTurn } from '../../src/lib/server/reco/turn';

const keys = (s: string) => titleSpans(s).map((x) => x.key);

describe('titleSpans', () => {
	it.each([
		['movies with a twist like Quiet Harbor', 'quiet harbor'],
		['shows like Dusk with small town secrets', 'dusk'],
		['something with the feel of Paper Knives', 'paper knives'],
		['anything with the same vibe as lost in the fog', 'lost in the fog'],
		['parang Quiet Harbor pero mas masaya', 'quiet harbor'],
		['I just finished Dusk, any movies like it?', 'dusk'],
		['Dusk was great, any movies like it?', 'dusk'],
		['like The Harbor', 'the harbor'],
		['like dusk with a twist', 'dusk']
	])('%s names %s', (text, key) => expect(keys(text)).toContain(key));
	it('reads the kind and the year beside a title', () => {
		expect(titleSpans('like the show Dusk').find((s) => s.key === 'dusk')?.kind).toBe('show');
		expect(titleSpans('like Dusk 2021').find((s) => s.key === 'dusk')?.year).toBe(2021);
	});
	it('finds none where nothing is compared', () => {
		expect(keys('I like dark comedies')).toEqual([]);
		expect(keys('I feel like something light')).toEqual([]);
		expect(keys('movies like dark comedies')).not.toContain('dark');
		expect(keys('something like it')).toEqual([]);
	});
	it('names the title to report when the catalog has none', () => {
		expect(likelyTitle('I just finished Paper Knives, any movies like it?')).toBe('Paper Knives');
		expect(likelyTitle('something funny')).toBeUndefined();
	});
});

describe('themes', () => {
	it('reads a relationship as one theme, in English or Filipino', () => {
		expect(themeTerms('an emotional father-and-son movie')).toEqual(themeTerms('father and son'));
		expect(plainTheme('pelikula tungkol sa magkapatid na nagkabati ulit')).toContain('siblings');
		expect(plainTheme('palabas tungkol sa politika')).toContain('politics');
	});
	it('leaves grammar and genre out of what is searched for', () => {
		expect(themeTerms('recommend me a good movie for tonight')).toEqual([]);
		expect(themeTerms('drama movies about lighthouses')).toEqual(['lightho']);
	});
});

describe('what a phrase means, not its words', () => {
	it.each([
		"Something I haven't watched yet",
		"movies I haven't seen",
		'yung hindi ko pa napapanood',
		"but exclude the ones I've already watched"
	])('"%s" is about the viewer’s log', (s) => {
		const t = readTurn(s);
		expect(t.unseen).toBe(true);
		expect(t.text).not.toMatch(/watched|seen|nood/);
	});
	it('"more of a love story" is a wish, not a request for more', () => {
		expect(readTurn('like Dusk but with more of a love story').more).toBe(false);
		expect(readTurn('more').more).toBe(true);
	});
	it('"hindi nakakatakot" rules horror out', () => {
		const f = parseQuery('may misteryo pero hindi nakakatakot');
		expect(f.genres).toEqual(['mystery']);
		expect(f.excludeGenres).toContain('horror');
	});
	it('a found family is not a family film', () => {
		expect(parseQuery('coworkers who become a found family').genres).toEqual([]);
		expect(parseQuery('a family movie').genres).toEqual(['family']);
	});
	it('tells a refinement from a new request', () => {
		for (const s of ['less intense', 'but funnier', 'something shorter', 'only from the 90s'])
			expect(refines(s), s).toBe(true);
		for (const s of ['movies about boxing', 'a horror movie', 'new topic'])
			expect(refines(s), s).toBe(false);
	});
	it('keeps the description and the milder rule through a follow-up', () => {
		const first = parseQuery('movies about grief');
		const next = parseQuery('less violent', first);
		expect(next).toMatchObject({ query: 'movies about grief', milder: true });
		expect(parseQuery('only from the 90s', next)).toMatchObject({
			query: 'movies about grief',
			milder: true
		});
	});
	it('accepts only ids from the client as the title and the skipped ones', () => {
		expect(sanitizeFilter({ anchorId: "x'; drop", skip: ['Q1', '<b>', 3] })).toEqual({
			skip: ['Q1']
		});
	});
});
