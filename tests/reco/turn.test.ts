// What a message asks beyond the film words: "more", "don't repeat", evidence concepts, hidden gems, release windows.
import { describe, expect, it } from 'vitest';
import { readTurn } from '../../src/lib/server/reco/turn';

describe('conversational instructions are not search words', () => {
	it.each([
		['more', ''],
		['five more', ''],
		["five more, don't repeat any", ''],
		['no repeats please', 'please'],
		['more horror movies without repeating', 'horror movies'],
		['give me another one', 'give me one']
	])('"%s" leaves "%s" to search', (said, left) => {
		expect(readTurn(said).text).toBe(left);
	});
	it('reads the flags and the count', () => {
		expect(readTurn('five more')).toMatchObject({ more: true, count: 5 });
		expect(readTurn("don't repeat any")).toMatchObject({ noRepeat: true, more: false });
		expect(readTurn('3 more').count).toBe(3);
	});
	it('leaves a new topic to the parser', () => {
		const t = readTurn("let's talk about another movie");
		expect(t.more).toBe(false);
		expect(t.text).toContain('another');
	});
});

describe('evidence concepts', () => {
	it('takes the concept out of the words and names it', () => {
		const t = readTurn('movies with a great plot twist');
		expect(t.concepts).toEqual(['plot_twist']);
		expect(t.text).not.toMatch(/twist/);
		expect(readTurn('psychological thrillers like Shutter Island').concepts).toEqual([
			'psychological_thriller'
		]);
		expect(readTurn('sci-fi with time travel').concepts).toEqual(['time_travel']);
		expect(readTurn('a feel-good movie').concepts).toEqual(['feel_good']);
	});
	it('finds no concept in ordinary requests', () => {
		expect(readTurn('a scary movie').concepts).toEqual([]);
	});
});

describe('how well known, how rated, and when', () => {
	it('hidden gems aim away from the famous; "highly rated" sets a bar', () => {
		expect(readTurn('hidden gems in sci-fi')).toMatchObject({ obscure: true, acclaimed: false });
		expect(readTurn('underrated horror').obscure).toBe(true);
		expect(readTurn('highly rated romantic comedies from the 2000s')).toMatchObject({
			acclaimed: true,
			obscure: false
		});
	});
	it('reads release windows, and "newer" stays relative to the last answer', () => {
		expect(readTurn('new releases').release).toBe('new');
		expect(readTurn('upcoming movies').release).toBe('upcoming');
		expect(readTurn('recent romantic comedies').release).toBe('recent');
		expect(readTurn('something newer').release).toBeNull();
	});
	it('never reads a capitalised title as an instruction', () => {
		const t = readTurn('a movie called Brand New Picture');
		expect(t.release).toBeNull();
		expect(t.text).toContain('Brand New Picture');
		expect(readTurn('Back to the Future again').more).toBe(true);
		expect(readTurn('The Latest Hit').release).toBeNull();
	});
});
