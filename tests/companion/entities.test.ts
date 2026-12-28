// Characters, actors and directors a request names, answered from stored credits and cast lists. Synthetic titles only.
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { handleCompanion } from '../../src/routes/api/companion/handle';
import { createDbUsageStore } from '../../src/lib/server/ai/store';
import { DEFAULT_LIMITS } from '../../src/lib/server/ai/budget';
import { retrieveCandidates, type RetrieveOptions } from '../../src/lib/server/ai/retrieve';
import {
	filmTmdb,
	franchiseEntries,
	franchises,
	user,
	watchEvents
} from '../../src/lib/server/db/schema';
import { resetFranchiseCache } from '../../src/lib/server/franchise/companion';
import { configureProviders } from '../../src/lib/server/providers';
import { testDb } from '../helpers/db';
import { addCredit, addFilm, addPerson } from '../catalog/seed';

const { db, close } = await testDb();
configureProviders({ tmdb: true });
afterEach(() => configureProviders({ tmdb: true }));
afterAll(async () => {
	configureProviders({ tmdb: false });
	await close();
});

let n = 0;
async function add(
	id: string,
	title: string,
	cast: [string, string | null][],
	o: { kind?: 'film' | 'show'; genre?: string; year?: number; directors?: string[] } = {}
) {
	const genre = o.genre ?? 'Action';
	await addFilm(db, id, {
		titleOriginal: title,
		titleKeys: [title.toLowerCase()],
		kind: o.kind ?? 'film',
		genres: [`${genre.toLowerCase()} film`],
		year: o.year ?? 2010
	});
	await db.insert(filmTmdb).values({
		filmId: id,
		tmdbId: ++n,
		overview: `${title} overview.`,
		genres: [genre],
		keywords: [],
		directors: o.directors ?? [],
		voteCount: 900,
		voteAverage: 7,
		extras: {
			releaseDate: null,
			companies: [],
			cast: cast.map(([name, character]) => ({ name, character, profile: null }))
		}
	});
}
// Vex, played by one actor across a franchise and a show; another Vex elsewhere; a "Detective Vex" who is neither.
await add(
	'Q1',
	'Skyfold',
	[
		['Tomas Hale', 'Vex'],
		['Ana Cruz', 'Orla']
	],
	{ year: 2011 }
);
await add(
	'Q2',
	'Skyfold Rising',
	[
		['Tomas Hale', 'Vex'],
		['Leo Tan', 'Mara Venn / Nightjar']
	],
	{ year: 2013, genre: 'Comedy' }
);
await add(
	'Q3',
	'Skyfold Falls',
	[
		['Tomas Hale', 'Vex (voice)'],
		['Leo Tan', 'Mara Venn']
	],
	{ year: 2018 }
);
await add('Q4', 'Plain Angels', [['Omar Diaz', 'Vex']], { genre: 'Comedy' });
await add('Q5', 'Missing Girls', [['Omar Diaz', 'Detective Vex']]);
await add('Q6', 'Skyfold Dawn', [['Ana Cruz', 'Orla']], { year: 2009 });
await add('Q7', 'Quiet Harbor', [['Tomas Hale', 'Peter Lund']], {
	genre: 'Drama',
	directors: ['Ana Cruz']
});
await add('Q8', 'Old Footage', [['Tomas Hale', 'Vex (archive footage)']]);
await add('S1', 'Vex', [['Tomas Hale', 'Vex']], { kind: 'show', year: 2021 });
await add('S2', 'Vault of Tricks', [['Ivy Moss', 'Someone']], { kind: 'show' });
// A first name nobody owns, and a surname that is also a word.
for (let i = 1; i <= 5; i++)
	await add(`J${i}`, `Errand ${i}`, [[`Extra ${'abcde'[i - 1]}`, 'Jack']], { genre: 'Drama' });
for (let i = 1; i <= 2; i++) await add(`W${i}`, `Snowed ${i}`, [['Kit Barlow', 'Lee Christmas']]);
await add('A1', 'Night Train', [['Sébastien Orlé', 'Conductor']]);
// Credits hold the Wikidata side: a director, and an actor the cast list lacks.
await addPerson(db, 'P1', 'Rosa Lindqvist');
await addPerson(db, 'P2', 'Tomas Hale');
await addCredit(db, 'Q1', 'P1', 'director');
await addCredit(db, 'Q7', 'P1', 'director');
await addCredit(db, 'Q6', 'P1', 'cast');
await addCredit(db, 'Q1', 'P2', 'cast');
await db
	.insert(franchises)
	.values({ slug: 'skyfold', name: 'Skyfold Saga', kind: 'film', description: 'x' });
await db.insert(franchiseEntries).values(
	['Q6', 'Q1', 'Q2', 'Q3'].map((filmId, i) => ({
		franchiseSlug: 'skyfold',
		position: i,
		title: `Entry ${i}`,
		type: 'film',
		filmId,
		releaseOrder: i + 1,
		confidence: 'reviewed'
	}))
);

const ask = (q: string, o: RetrieveOptions = {}) =>
	retrieveCandidates(db, q, { mode: 'film', ...o });
const ids = (r: { candidates: { id: string }[] }) => r.candidates.map((c) => c.id);
const set = (r: { candidates: { id: string }[] }) => ids(r).sort();
const kinds = (r: { notes: { kind: string }[] }) => r.notes.map((x) => x.kind);

describe('character appearances', () => {
	it.each([
		'movies involving Vex',
		'movies featuring Vex',
		'movies with vex',
		'Vex movies',
		'movies where Vex appears'
	])('%s: only titles whose cast list has the character, the best-known one first', async (q) => {
		const r = await ask(q);
		expect(set(r)).toEqual(['Q1', 'Q2', 'Q3', 'Q4']);
		expect(ids(r).at(-1)).toBe('Q4');
		expect(r.match).toEqual({ kind: 'person', name: 'Vex' });
		expect(r.reasons.get('Q1')).toContain('Tomas Hale as Vex');
		expect(r.notes).toContainEqual({ kind: 'shared_name', name: 'Vex', main: true });
	});
	it('stays with the kind chosen: the show with the character, not the films', async () => {
		const r = await ask('shows featuring Vex', { mode: 'show' });
		expect(ids(r)).toEqual(['S1']);
		expect(kinds(r)).not.toContain('shared_name');
	});
	it('"shows like Vex" is about the title, not the character', async () => {
		const r = await ask('shows like Vex', { mode: 'show' });
		expect(r.match).toEqual({ kind: 'anchor', title: 'Vex' });
		expect(ids(r)).not.toContain('S1');
	});
	it('knows one part under two names, by the same actor', async () => {
		expect(set(await ask('movies featuring Nightjar'))).toEqual(['Q2', 'Q3']);
	});
	it('has nothing to go by while TMDB is off', async () => {
		configureProviders({ tmdb: false });
		expect((await ask('movies featuring Vex')).match.kind).not.toBe('person');
	});
});

describe('actors and directors', () => {
	it('finds an actor in the cast lists as well as in the credits', async () => {
		expect(set(await ask('movies with Tomas Hale'))).toEqual(['Q1', 'Q2', 'Q3', 'Q7', 'Q8']);
		expect(set(await ask('movies starring Hale'))).toEqual(['Q1', 'Q2', 'Q3', 'Q7', 'Q8']);
		expect(ids(await ask('movies with Sebastien Orle'))).toEqual(['A1']);
	});
	it('an actor in a part means both', async () => {
		expect(set(await ask('movies with Tomas Hale as Vex'))).toEqual(['Q1', 'Q2', 'Q3']);
	});
	it('directing and acting are told apart', async () => {
		expect(set(await ask('movies directed by Rosa Lindqvist'))).toEqual(['Q1', 'Q7']);
		expect(ids(await ask('movies starring Rosa Lindqvist'))).toEqual(['Q6']);
		expect(ids(await ask('movies directed by Ana Cruz'))).toEqual(['Q7']);
	});
});

describe('names together, and with other limits', () => {
	it('a franchise and a character: the titles that have both', async () => {
		const r = await ask('Skyfold Saga movies with Vex');
		expect(ids(r)).toEqual(['Q1', 'Q2', 'Q3']);
		expect(set(await ask('Skyfold Saga movies with Omar Diaz'))).toEqual([]);
	});
	it('a genre or a follow-up stays inside the franchise', async () => {
		expect(ids(await ask('Skyfold Saga movies'))).toEqual(['Q6', 'Q1', 'Q2', 'Q3']);
		for (const q of ['Skyfold Saga movies', 'Skyfold Saga movies with Vex']) {
			const { intent } = await ask(q);
			const next = (text: string) => ask(text, { intent, previousText: q });
			expect(ids(await next('only the comedies'))).toEqual(['Q2']);
			expect(ids(await next('only from after 2015'))).toEqual(['Q3']);
			expect(ids(await next('only the horror ones'))).toEqual([]);
		}
	});
	it('a genre word in the name of the franchise is not a genre asked for', async () => {
		await db
			.insert(franchises)
			.values({ slug: 'comedy-wars', name: 'Comedy Wars', kind: 'film', description: 'x' });
		await db.insert(franchiseEntries).values({
			franchiseSlug: 'comedy-wars',
			position: 0,
			title: 'Errand 1',
			type: 'film',
			filmId: 'J1',
			releaseOrder: 1,
			confidence: 'reviewed'
		});
		resetFranchiseCache();
		expect(ids(await ask('Comedy Wars movies'))).toEqual(['J1']);
	});
	it('"and" asks for both, "or" for either', async () => {
		expect(ids(await ask('movies with Vex and Orla'))).toEqual(['Q1']);
		expect(set(await ask('movies with Orla or Nightjar'))).toEqual(['Q1', 'Q2', 'Q3', 'Q6']);
	});
	it('a genre narrows it', async () => {
		expect(set(await ask('comedies with Tomas Hale'))).toEqual(['Q2']);
	});
	it('says which name nobody has, and answers for the other', async () => {
		const r = await ask('movies with Orla and Zzyxo');
		expect(set(r)).toEqual(['Q1', 'Q6']);
		expect(r.notes).toContainEqual({ kind: 'unknown_name', name: 'Zzyxo' });
	});
	it('leaves out what the viewer has watched and what was shown', async () => {
		await db.insert(user).values({ id: 'u1', name: 'U', email: 'u1@example.test' });
		await db
			.insert(watchEvents)
			.values({ userId: 'u1', filmId: 'Q1' } as typeof watchEvents.$inferInsert);
		const r = await ask('movies featuring Vex, more', { userId: 'u1', shown: ['Q2'] });
		expect(ids(r)).toEqual(['Q3', 'Q4']);
	});
	it('a follow-up keeps them', async () => {
		const first = await ask('movies featuring Vex');
		const next = await ask('only the comedies', {
			intent: first.intent,
			previousText: 'movies featuring Vex'
		});
		expect(set(next)).toEqual(['Q2', 'Q4']);
		const other = await ask('drama movies', {
			intent: first.intent,
			previousText: 'movies featuring Vex'
		});
		expect(other.match.kind).not.toBe('person');
	});
});

describe('words that may not be a name', () => {
	it('a first name many characters share is offered as unsure', async () => {
		const r = await ask('movies with Jack');
		expect(r.candidates).toHaveLength(5);
		expect(r.notes).toContainEqual({ kind: 'shared_name', name: 'Jack', main: false });
	});
	it.each(['christmas movies', 'movies about christmas', 'movies with jack', 'movies with a vex'])(
		'"%s" is not taken for somebody',
		async (q) => expect((await ask(q)).match.kind).not.toBe('person')
	);
});

describe('the answer', () => {
	const env = (ai: boolean, fetch = vi.fn()) => ({
		db,
		store: createDbUsageStore(db),
		fetch: fetch as unknown as typeof globalThis.fetch,
		accountId: 'a',
		token: 't',
		limits: { ...DEFAULT_LIMITS, enabled: ai },
		ipSecret: 's',
		semantic: () => Promise.resolve(null)
	});
	const send = (message: string, e: ReturnType<typeof env>) =>
		handleCompanion(e, {
			body: { message, mode: 'film', shown: [], intent: {} },
			ip: '203.0.113.5'
		});

	it('without AI: names them and shows only their titles', async () => {
		const r = await send('movies featuring Vex', env(false));
		expect(r.reply).toMatch(/films with Vex/);
		expect(r.picks.map((p) => p.film.id).sort()).toEqual(['Q1', 'Q2', 'Q3', 'Q4']);
	});
	it('with none: says so, and that cast lists are not complete', async () => {
		const r = await send('Skyfold Saga movies with Omar Diaz', env(false));
		expect(r.picks).toEqual([]);
		expect(r.reply).toMatch(/Omar Diaz/);
		expect(r.reply).toMatch(/leading names/);
	});
	it('with AI: the model may only choose among verified titles, and is told they are', async () => {
		const fetch = vi.fn(() =>
			Promise.resolve(
				Response.json({
					success: true,
					result: {
						response: {
							reply: 'These share the same trickster.',
							picks: [
								{ id: 'Q5', reason: '' },
								{ id: 'Q1', reason: '' }
							],
							not_found: false
						},
						usage: { prompt_tokens: 100, completion_tokens: 20 }
					}
				})
			)
		);
		const r = await send('movies featuring Vex', env(true, fetch as never));
		expect(JSON.stringify(fetch.mock.calls)).toContain('every title has Vex in its credits');
		expect(r.picks.map((p) => p.film.id)).not.toContain('Q5');
		expect(r.picks.length).toBeGreaterThan(0);
	});
});
