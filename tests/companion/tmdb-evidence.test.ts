// TMDB's genres, keywords and overview as evidence for retrieval, and the switch that removes all of it.
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { retrieveCandidates } from '../../src/lib/server/ai/retrieve';
import { filmTmdb } from '../../src/lib/server/db/schema';
import { configureProviders } from '../../src/lib/server/providers';
import { addFilm } from '../catalog/seed';
import { testDb } from '../helpers/db';

const { db, close } = await testDb();
afterAll(close);
afterEach(() => configureProviders({ tmdb: false }));
const ask = (text: string) => retrieveCandidates(db, text, {});
const ids = async (text: string) => (await ask(text)).candidates.map((c) => c.id).sort();
const tmdb = (filmId: string, n: number, o: Partial<typeof filmTmdb.$inferInsert>) =>
	db.insert(filmTmdb).values({ filmId, tmdbId: n, ...o });

// No Wikidata genre and no Wikipedia lead: only TMDB knows anything about these.
await addFilm(db, 'DREAD', {
	titleOriginal: 'Dread Island',
	genres: [],
	year: 2015,
	countries: ['Philippines']
});
await tmdb('DREAD', 1, {
	genres: ['Horror', 'Thriller'],
	overview: 'Campers are hunted by a killer.',
	keywords: ['slasher']
});
await addFilm(db, 'GHOST', {
	titleOriginal: 'The Quiet House',
	genres: [],
	year: 2016,
	countries: ['Philippines']
});
await tmdb('GHOST', 2, {
	genres: ['Horror'],
	overview: 'A family moves in.',
	keywords: ['ghost', 'haunted house']
});
await addFilm(db, 'LAUGH', {
	titleOriginal: 'Just Laughs',
	genres: [],
	year: 2017,
	countries: ['Philippines']
});
await tmdb('LAUGH', 3, {
	genres: ['Comedy'],
	overview: 'Two cousins open a bakery.',
	keywords: ['bakery']
});

describe('TMDB on', () => {
	it('finds an unlabelled film by TMDB genre', async () => {
		configureProviders({ tmdb: true });
		const r = await ids('Filipino horror movies');
		expect(r).toContain('DREAD');
		expect(r).not.toContain('LAUGH');
	});
	it('keeps a film out of "horror without ghosts" when its TMDB keywords say ghost, and keeps the clean one', async () => {
		configureProviders({ tmdb: true });
		const r = await ids('Filipino horror movies without ghosts');
		expect(r).toContain('DREAD');
		expect(r).not.toContain('GHOST');
	});
});

describe('TMDB off', () => {
	it('sees none of it: no genre, no keyword, no text', async () => {
		configureProviders({ tmdb: false });
		expect(await ids('Filipino horror movies')).not.toContain('DREAD');
		expect(await ids('Filipino horror movies without ghosts')).not.toContain('DREAD');
	});
});
