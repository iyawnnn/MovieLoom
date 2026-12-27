import { describe, expect, it } from 'vitest';
import { readMedium } from '../../src/lib/server/reco/medium';

const read = (s: string) => {
	const o: Record<string, unknown> = { ...readMedium(s) };
	delete o.text;
	return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
};

describe('films, shows or both', () => {
	it.each([
		['good crime tv shows', 'show'],
		['any series to binge?', 'show'],
		['what is a good show', 'show'],
		['may magandang teleserye ba?', 'show'],
		['horror movies', 'film'],
		['the best film series', 'film'],
		['a good tv movie', 'film'],
		['movies and tv shows about space', 'all'],
		['shows like Fargo', 'show'],
		['show about friends sharing a flat', 'show'],
		['movies like The Morning Show', 'film'],
		['something like Titanic but a series', 'show']
	])('%s: %s', (text, medium) => expect(readMedium(text).medium).toBe(medium));

	it.each([
		'show me something scary',
		'can you show me a thriller',
		'please show more',
		'something like The Truman Show',
		'funny and short'
	])('says nothing in "%s"', (text) => expect(readMedium(text).medium).toBeUndefined());
});

describe('limits only a show has', () => {
	it.each<[string, Record<string, unknown>]>([
		['shows with only one season', { minSeasons: 1, maxSeasons: 1 }],
		['crime shows under 3 seasons', { maxSeasons: 2 }],
		['comedies with at least five seasons', { minSeasons: 5 }],
		['more than 2 seasons', { minSeasons: 3 }],
		['3 seasons or less', { maxSeasons: 3 }],
		['series with less than 10 episodes', { maxEpisodes: 9 }],
		['shows with up to 10 episodes', { maxEpisodes: 10 }],
		['best miniseries', { mini: true }],
		['finished fantasy series', { ended: true }],
		['shows still running', { ended: false }]
	])('%s', (text, want) => expect(read(text)).toEqual({ medium: 'show', ...want }));

	it('is not read from a request for films', () => {
		expect(read('a film about a finished war')).toEqual({ medium: 'film' });
	});

	it('hands the rest to the film parser in words it knows', () => {
		expect(readMedium('romantic k-dramas').text).toBe('romantic korean drama');
		expect(readMedium('comedy with half-hour episodes').text).toContain('under 35 minutes');
		expect(readMedium('a limited series about crime').text).toBe('a series about crime');
	});
});
