import { expect, it } from 'vitest';
import { embedText } from '../../src/lib/server/ai/embed';

const base = { title: 'Gabi', year: 2010, genres: [] as string[], countries: ['Philippines'] };

it('without TMDB the document is exactly what Wikidata and Wikipedia give', () => {
	expect(embedText({ ...base, lead: 'A horror film.' })).toBe(
		'Gabi. 2010; Philippines. A horror film.'
	);
});
it('with TMDB it adds genres and themes and uses the overview only when there is no lead', () => {
	const tmdb = {
		overview: 'Campers are hunted.',
		genres: ['Horror'],
		keywords: ['slasher', 'camp']
	};
	expect(embedText({ ...base, lead: null, tmdb })).toBe(
		'Gabi. 2010; Philippines; horror. Campers are hunted. Themes: slasher, camp.'
	);
	expect(embedText({ ...base, lead: 'A Wikipedia lead.', tmdb })).toContain('A Wikipedia lead.');
	expect(embedText({ ...base, lead: 'A Wikipedia lead.', tmdb })).not.toContain('Campers');
});
