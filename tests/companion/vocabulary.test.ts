import { afterAll, describe, expect, it } from 'vitest';
import { parseQuery } from '../../src/lib/server/reco/parse';
import { retrieveCandidates, titleQuery } from '../../src/lib/server/ai/retrieve';
import { testDb } from '../helpers/db';
import { addFilm } from '../catalog/seed';

describe('parseQuery vocabulary: English and Taglish mood and genre words', () => {
	it.each([
		['gusto ko ng nakakatakot na pelikula', ['horror']],
		['mga katatakutan na movie', ['horror']],
		['nakakatakot-takot na pelikula', ['horror']],
		['something creepy', ['horror']],
		['nakakatawa na pelikula', ['comedy']],
		['gusto ko ng nakakatuwa at nakakatawa', ['comedy']],
		['drama na nakakaiyak', ['drama']],
		['malungkot na pelikula', ['drama']],
		['pelikulang pag-ibig', ['romance']],
		['romantiko na movie', ['romance']],
		['nakakakilig na pelikula', ['romance']],
		['aksyon na pelikula', ['action']],
		['kapanapanabik na pelikula', ['thriller']],
		['nakakakaba na movie', ['thriller']],
		['a tense thriller', ['thriller']],
		['family-friendly comedy', ['comedy', 'family']],
		['pelikulang pambata', ['family']],
		['misteryo na movie', ['mystery']]
	])('%s -> %j', (text, genres) => {
		expect(parseQuery(text).genres.sort()).toEqual([...genres].sort());
	});

	it('keeps thriller and crime apart', () => {
		expect(parseQuery('a thriller').genres).toEqual(['thriller']);
		expect(parseQuery('a crime movie').genres).toEqual(['crime']);
	});

	it('does not read "I love ..." as a romance request', () => {
		expect(parseQuery('I love scary movies').genres).toEqual(['horror']);
		expect(parseQuery('a love story').genres).toEqual(['romance']);
	});

	it('does not match inside longer words', () => {
		expect(parseQuery('a familiar face').genres).toEqual([]);
		expect(parseQuery('kidsfoo').genres).toEqual([]);
	});
});

describe('titleQuery', () => {
	it.each([
		['something similar to Film Alpha?', 'Film Alpha', true],
		['movies like "Film Beta" please', 'Film Beta', true],
		['parang Film Gamma', 'Film Gamma', true],
		['tell me about "Film Delta"', 'Film Delta', false],
		['I like scary movies', 'I like scary movies', false]
	])('%s', (text, query, similar) => {
		expect(titleQuery(text)).toEqual({ query, similar });
	});
});

// Synthetic films only: labels follow the catalog's Wikidata style, titles are placeholders.
const { db, close } = await testDb();
afterAll(close);
await addFilm(db, 'Q1', { titleOriginal: 'Zork Thrill', genres: ['thriller film'], year: 2001 });
await addFilm(db, 'Q2', {
	titleOriginal: 'Plim Chase',
	genres: ['crime thriller film', 'crime film'],
	year: 2003
});
await addFilm(db, 'Q3', { titleOriginal: 'Borf Gang', genres: ['crime film'], year: 1972 });
await addFilm(db, 'Q4', { titleOriginal: 'Quux Fright', genres: ['horror film'], year: 1999 });
await addFilm(db, 'Q5', {
	titleOriginal: 'Wibble Laughs',
	genres: ['comedy film', 'family film'],
	year: 2010
});
await addFilm(db, 'Q6', { titleOriginal: 'Snorf Giggle', genres: ['comedy film'], year: 2012 });
await addFilm(db, 'Q7', { titleOriginal: 'Gronk Kids', genres: ['family film'], year: 2015 });
await addFilm(db, 'Q8', {
	titleOriginal: 'Anchor Tale',
	genres: ['drama film', 'war film'],
	year: 1990
});
await addFilm(db, 'Q9', { titleOriginal: 'Sibling Tale', genres: ['drama film'], year: 1995 });
await addFilm(db, 'Q10', {
	titleOriginal: 'Cousin Tale',
	genres: ['drama film', 'war film'],
	year: 1998
});
await addFilm(db, 'Q11', { titleOriginal: 'Unrated Fright', genres: ['horror film'], tier: 'B' });

const ids = async (text: string, o = {}) =>
	(await retrieveCandidates(db, text, o)).candidates.map((c) => c.id);

describe('retrieveCandidates honours the requested genre', () => {
	it('a thriller request never returns plain crime films', async () => {
		const got = await ids('give me a thriller');
		expect(got.sort()).toEqual(['Q1', 'Q2']);
		expect(got).not.toContain('Q3');
	});

	it('a Taglish horror request reaches the horror film, tier A only', async () => {
		expect(await ids('gusto ko ng nakakatakot na pelikula')).toEqual(['Q4']);
	});

	it('ranks films matching both requested genres first', async () => {
		const got = await ids('family-friendly comedy');
		expect(got[0]).toBe('Q5');
		expect(got.sort()).toEqual(['Q5', 'Q6', 'Q7']);
	});

	it('tops up a genre answer from title search only with films of that genre', async () => {
		// Tier B "Unrated Fright" is reachable by its title and is horror; tier A "Borf Gang" is crime, so it stays out.
		expect((await ids('a scary movie called Unrated Fright')).sort()).toEqual(['Q11', 'Q4']);
		expect(await ids('a scary movie called Borf Gang')).toEqual(['Q4']);
	});

	it('"similar to X" returns films sharing X genres, ranked by overlap, never X itself', async () => {
		const got = await ids('something similar to Anchor Tale');
		expect(got).not.toContain('Q8');
		expect(got.slice(0, 1)).toEqual(['Q10']); // shares both genres
		expect(got).toContain('Q9');
		expect(got).not.toContain('Q4');
	});

	it('"similar to" an unknown title returns nothing rather than guessing', async () => {
		expect(await ids('similar to Nonexistent Qwxz Movie')).toEqual([]);
	});

	it('a quoted title is searched on its own, not the whole sentence', async () => {
		expect(await ids('tell me about "Zork Thrill" please')).toContain('Q1');
	});
});
