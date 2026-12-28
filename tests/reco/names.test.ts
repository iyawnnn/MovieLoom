import { describe, expect, it } from 'vitest';
import { characterNames, looseNames, plainName, readNames } from '../../src/lib/server/reco/names';

const read = (q: string) => readNames(q).flatMap((l) => l.names.map((n) => [n.role, n.tries[0]]));

describe('the names a request holds', () => {
	it.each<[string, string[][]]>([
		['movies featuring Vex', [['any', 'Vex']]],
		['movies involving the Vex', [['any', 'Vex']]],
		[
			'movies with Ana Cruz as Vex',
			[
				['any', 'Ana Cruz'],
				['character', 'Vex']
			]
		],
		[
			'movies directed by Ana Cruz with Leo Tan',
			[
				['director', 'Ana Cruz'],
				['any', 'Leo Tan']
			]
		],
		[
			'90s films starring Ana Cruz and Leo Tan',
			[
				['cast', 'Ana Cruz'],
				['cast', 'Leo Tan']
			]
		],
		['movies where Vex appears', [['any', 'Vex']]],
		['movies with Vex causing trouble', [['any', 'Vex']]],
		['movies with Vex but not Orla', [['any', 'Vex']]],
		['pelikula ni Ana Cruz', [['any', 'Ana Cruz']]]
	])('%s', (q, names) => expect(read(q)).toEqual(names));

	it.each([
		'movies with a twist',
		'movies like Vex',
		'where do I start with Vex',
		'movies based on a book written by Ana Cruz'
	])('%s names nobody', (q) => expect(read(q)).toEqual([]));
	it('knows "or" from "and"', () => {
		expect(readNames('movies with Vex or Orla')[0].any).toBe(true);
		expect(readNames('movies with Vex and Orla')[0].any).toBe(false);
	});
	it('finds a name with no cue, and leaves a bare name to title search', () => {
		expect(looseNames('Vex movies').map((n) => n.tries[0])).toEqual(['Vex']);
		expect(looseNames('Vex')).toEqual([]);
	});
});

describe('cast labels', () => {
	it.each<[string | null, string[]]>([
		['Mara Venn / Nightjar (voice)', ['Mara Venn', 'Nightjar']],
		['Nightjar (Mara Venn)', ['Nightjar', 'Mara Venn']],
		['Vex (archive footage)', []],
		[null, []]
	])('%s', (label, names) => expect(characterNames(label)).toEqual(names));
	it('sets a title aside, not a job', () => {
		expect(plainName('The Vex')).toBe('vex');
		expect(plainName('Lord Vex')).toBe('vex');
		expect(plainName('Detective Vex')).toBe('detective vex');
	});
});
