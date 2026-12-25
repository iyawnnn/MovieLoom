// Retrieval that reads a film's own description as well as its labels, and says so when the viewer's settings hide the answer.
import { afterAll, describe, expect, it } from 'vitest';
import { retrieveCandidates } from '../../src/lib/server/ai/retrieve';
import { filmText } from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { addCredit, addFilm, addPerson, addSeries } from '../catalog/seed';

const { db, close } = await testDb();
afterAll(close);
const lead = (filmId: string, text: string) =>
	db
		.insert(filmText)
		.values({ filmId, lead: text, pageTitle: filmId, pageUrl: `https://example.test/${filmId}` });
const ask = (text: string, o = {}) => retrieveCandidates(db, text, o);
const ids = (r: Awaited<ReturnType<typeof ask>>) => r.candidates.map((c) => c.id).sort();

// A film with no genre label at all, whose lead says what it is.
await addFilm(db, 'UNLABELLED', {
	titleOriginal: 'Gabi',
	genres: [],
	year: 2010,
	countries: ['Philippines']
});
await lead('UNLABELLED', 'Gabi is a 2010 Filipino horror film directed by someone.');
// Labelled comedy, but the lead calls it a romantic comedy.
await addFilm(db, 'ROMCOM', { titleOriginal: 'Meet Them', genres: ['comedy film'], year: 2004 });
await lead('ROMCOM', 'Meet Them is a 2004 American romantic comedy film.');
await addFilm(db, 'PLAIN', { titleOriginal: 'Just Laughs', genres: ['comedy film'], year: 2005 });
await lead('PLAIN', 'Just Laughs is a 2005 American comedy film.');
// Spoken language is not country of origin.
await addFilm(db, 'ES', {
	titleOriginal: 'La Noche',
	genres: ['thriller film'],
	year: 2011,
	countries: ['Mexico'],
	languages: ['Spanish']
});
await addFilm(db, 'SPAIN_EN', {
	titleOriginal: 'Night Madrid',
	genres: ['thriller film'],
	year: 2012,
	countries: ['Spain'],
	languages: ['English']
});
// A director whose films are all hidden by the Mature setting.
await addPerson(db, 'P1', 'Quentin Examplino');
await addFilm(db, 'M1', {
	titleOriginal: 'Blood Money',
	genres: ['war film'],
	year: 1994,
	mature: true
});
await addCredit(db, 'M1', 'P1', 'director');
await addFilm(db, 'WAR1', { titleOriginal: 'Trench', genres: ['war film'], year: 1999 });
// A series whose name is a genre word and a film word.
await addFilm(db, 'SM1', { titleOriginal: 'Scary Movie 9', genres: ['parody film'], year: 2020 });
await addSeries(db, 'S-SM', 'Scary Movie', [{ filmId: 'SM1' }]);
await addFilm(db, 'H1', { titleOriginal: 'Night One', genres: ['horror film'], year: 2001 });
await addFilm(db, 'H2', { titleOriginal: 'Night Two', genres: ['horror film'], year: 2002 });
for (const i of [3, 4, 5, 6])
	await addFilm(db, `HF${i}`, {
		titleOriginal: `Pinoy Dread ${i}`,
		genres: ['horror film'],
		year: 2000 + i,
		countries: ['Philippines']
	});

describe('descriptions as evidence', () => {
	it('finds a film with no genre label when its lead says it is that genre', async () => {
		expect(ids(await ask('Filipino horror movies'))).toContain('UNLABELLED');
	});
	it('leaves out a "romantic comedy" from "comedies with no romance" even when its labels say only comedy', async () => {
		const r = ids(await ask('comedies with no romance'));
		expect(r).toContain('PLAIN');
		expect(r).not.toContain('ROMCOM');
	});
});

describe('language, not country', () => {
	it('"Spanish language thrillers" matches what is spoken', async () => {
		expect(ids(await ask('Spanish language thrillers'))).toEqual(['ES']);
		expect(ids(await ask('Spanish thrillers'))).toEqual(['SPAIN_EN']);
	});
});

describe('hidden films are offered, not replaced', () => {
	it('a named director whose films are all Mature gets the hidden count and no unrelated films', async () => {
		const r = await ask('war movies directed by Quentin Examplino');
		expect(r.candidates.map((c) => c.id)).not.toContain('WAR1');
		expect(r.notes).toContainEqual({ kind: 'hidden_mature', count: 1 });
	});
	it('and shows them once the setting allows it', async () => {
		expect(ids(await ask('movies directed by Quentin Examplino', { includeMature: true }))).toEqual(
			['M1']
		);
	});
});

describe('a genre word that is also a series name', () => {
	it('"scary movies" is a request for horror, not for the Scary Movie series', async () => {
		const r = await ask('scary movies');
		expect(r.match.kind).not.toBe('franchise');
		expect(ids(r)).toContain('H1');
	});
	it('the exact series name still finds the series', async () => {
		expect(ids(await ask('Scary Movie'))).toContain('SM1');
	});
});

describe('a refinement may bring earlier films back; "more" may not', () => {
	it('"only Filipino" after the first answer still answers from what fits', async () => {
		const first = await ask('horror movies');
		const shown = first.candidates.map((c) => c.id);
		const r = await ask('only Filipino movies', { shown, intent: first.intent });
		expect(r.candidates.length).toBeGreaterThan(0);
		expect(r.candidates.every((c) => c.id.startsWith('HF') || c.id === 'UNLABELLED')).toBe(true);
	});
	it('"more" never repeats', async () => {
		const first = await ask('horror movies');
		const shown = first.candidates.map((c) => c.id);
		const more = await ask('more', { shown, intent: first.intent });
		expect(more.candidates.some((c) => shown.includes(c.id))).toBe(false);
	});
});

describe('topics, themes and dates that must hold', () => {
	it('"set in Paris" needs Paris in the opening of the lead, and never falls back to popular films', async () => {
		await addFilm(db, 'PARIS', {
			titleOriginal: 'Amour Seine',
			genres: ['romance film'],
			year: 2000
		});
		await lead('PARIS', 'Amour Seine is a 2000 romance film set in Paris about two strangers.');
		await addFilm(db, 'ROME', {
			titleOriginal: 'Amore Tevere',
			genres: ['romance film'],
			year: 2001
		});
		await lead('ROME', 'Amore Tevere is a 2001 romance film set in Rome.');
		expect(ids(await ask('romantic movies set in Paris'))).toEqual(['PARIS']);
		expect((await ask('romantic movies set in Atlantis')).candidates).toEqual([]);
	});
	it('a theme on its own ("coming-of-age films") is a filter', async () => {
		await addFilm(db, 'COA', {
			titleOriginal: 'Summer Years',
			genres: ['coming-of-age film'],
			year: 1995
		});
		await addFilm(db, 'NOCOA', { titleOriginal: 'Gunfight', genres: ['action film'], year: 1996 });
		expect(ids(await ask('coming-of-age films from the 90s'))).toEqual(['COA']);
	});
	it('"before 2000" is a date, not the Before series', async () => {
		await addFilm(db, 'BF1', {
			titleOriginal: 'Before Dawn',
			genres: ['romance film'],
			year: 1995
		});
		await addSeries(db, 'S-BEFORE', 'Before', [{ filmId: 'BF1' }]);
		const first = await ask('romance movies');
		const r = await ask('only the ones before 2000', { shown: [], intent: first.intent });
		expect(r.match.kind).not.toBe('franchise');
	});
});

describe('words the vocabulary does not know are still required', () => {
	it('"submarine thrillers" keeps thrillers that say it when enough do, and relaxes with a note when too few', async () => {
		for (const [id, text] of [
			['SUB1', 'a thriller film aboard a submarine'],
			['SUB2', 'a thriller film about a submarine crew'],
			['SUB3', 'a thriller film set on a submarine'],
			['LAND1', 'a thriller film about a bank robbery']
		] as const) {
			await addFilm(db, id, { titleOriginal: 'T ' + id, genres: ['thriller film'], year: 1995 });
			await lead(id, `T ${id} is a 1995 ${text}.`);
		}
		const strict = await ask('submarine thrillers');
		expect(ids(strict)).toEqual(['SUB1', 'SUB2', 'SUB3']);
		const few = await ask('bank robbery thrillers');
		expect(ids(few)).toContain('LAND1');
		const none = await ask('zeppelin thrillers');
		expect(ids(none).length).toBeGreaterThan(0); // relaxed, not empty
		expect(none.notes).toContainEqual(expect.objectContaining({ kind: 'unmatched' }));
	});
});
