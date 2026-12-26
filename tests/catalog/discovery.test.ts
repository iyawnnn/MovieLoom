// Evidence-based discovery: ratings, the quality score, concept rules and home categories, all from stored TMDB data.
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { getHomeShelves } from '../../src/lib/server/catalog';
import { toRating } from '../../src/lib/server/catalog/quality';
import { CATEGORIES, loadCategory } from '../../src/lib/server/discover/categories';
import { discoverList, filmTmdb } from '../../src/lib/server/db/schema';
import { configureProviders } from '../../src/lib/server/providers';
import { retrieveCandidates } from '../../src/lib/server/ai/retrieve';
import { testDb } from '../helpers/db';
import { addFilm } from './seed';

const { db, close } = await testDb();
afterAll(close);
afterEach(() => configureProviders({ tmdb: false }));
const NOW = new Date('2026-12-26T00:00:00Z');
const t = (filmId: string, n: number, o: Partial<typeof filmTmdb.$inferInsert>) =>
	db.insert(filmTmdb).values({ filmId, tmdbId: n, ...o });
const cat = (id: string) => CATEGORIES.find((c) => c.id === id)!;
const load = async (id: string) => (await loadCategory(db, {}, cat(id), NOW)).map((f) => f.id);

// Plot twists: tagged, well voted. One has a better score but a handful of votes.
await addFilm(db, 'TW1', { titleOriginal: 'Twist One', year: 2006, genres: ['drama film'] });
await t('TW1', 1, {
	voteAverage: 8.2,
	voteCount: 18000,
	keywords: ['plot twist', 'unreliable narrator', 'amnesia'],
	genres: ['Drama']
});
await addFilm(db, 'TW2', { titleOriginal: 'Twist Two', year: 2010, genres: ['drama film'] });
await t('TW2', 2, {
	voteAverage: 7.1,
	voteCount: 1500,
	keywords: ['twist ending', 'time loop'],
	genres: ['Thriller']
});
// A twist tag and nothing else is not a mind-bending film.
await addFilm(db, 'TW4', { titleOriginal: 'Twist Only', year: 2011, genres: ['drama film'] });
await t('TW4', 13, {
	voteAverage: 8,
	voteCount: 9000,
	keywords: ['plot twist', 'family'],
	genres: ['Drama']
});
await addFilm(db, 'TW3', { titleOriginal: 'Twist Few Votes', year: 2012, genres: ['drama film'] });
await t('TW3', 3, { voteAverage: 9.4, voteCount: 12, keywords: ['plot twist'], genres: ['Drama'] });
await addFilm(db, 'THRILL', {
	titleOriginal: 'Plain Thriller',
	year: 2012,
	genres: ['thriller film']
});
await t('THRILL', 4, {
	voteAverage: 7,
	voteCount: 5000,
	keywords: ['chase'],
	genres: ['Thriller']
});

// Horror: one realistic, one supernatural, one with too little TMDB data to judge.
await addFilm(db, 'HR1', { titleOriginal: 'Cabin Killer', year: 2014, genres: ['horror film'] });
await t('HR1', 5, {
	voteAverage: 6.5,
	voteCount: 2000,
	genres: ['Horror', 'Thriller'],
	overview: 'Campers are hunted by a killer.',
	keywords: ['slasher', 'murder', 'woods']
});
await addFilm(db, 'HR2', { titleOriginal: 'Haunted Hall', year: 2015, genres: ['horror film'] });
await t('HR2', 6, {
	voteAverage: 7,
	voteCount: 4000,
	genres: ['Horror'],
	overview: 'A family moves in.',
	keywords: ['ghost', 'haunted house', 'curse']
});
await addFilm(db, 'HR3', { titleOriginal: 'Unknown Horror', year: 2016, genres: ['horror film'] });
await t('HR3', 7, { voteAverage: 6, voteCount: 1000, genres: ['Horror'], keywords: ['dark'] });

// Rom-coms, and an animated one that must not count.
await addFilm(db, 'RC1', {
	titleOriginal: 'Rom Com 2005',
	year: 2005,
	genres: ['romantic comedy film']
});
await t('RC1', 8, {
	voteAverage: 7.2,
	voteCount: 6000,
	genres: ['Comedy', 'Romance'],
	keywords: ['wedding']
});
await addFilm(db, 'RC2', {
	titleOriginal: 'Animated Fairy Tale',
	year: 2004,
	genres: ['animated film']
});
await t('RC2', 9, {
	voteAverage: 7.4,
	voteCount: 14000,
	genres: ['Animation', 'Comedy', 'Romance'],
	keywords: ['ogre']
});

// New and upcoming.
await addFilm(db, 'NEW1', {
	titleOriginal: 'This Autumn',
	year: 2026,
	genres: ['drama film'],
	releaseDate: '2026-10-10'
});
await t('NEW1', 10, { voteAverage: 7, voteCount: 400, popularity: 40, genres: ['Drama'] });
await addFilm(db, 'UP1', {
	titleOriginal: 'Next Spring',
	year: 2027,
	genres: ['adventure film'],
	releaseDate: '2027-04-01'
});
await t('UP1', 11, { popularity: 12, genres: ['Adventure'], status: 'In Production' });
await db.insert(discoverList).values({ list: 'upcoming', filmId: 'UP1', rank: 1 });

// Wikidata labels a war drama "horror film"; TMDB, which has described it, says Drama and War.
await addFilm(db, 'NOISY', {
	titleOriginal: 'Noisy Labels',
	year: 1979,
	genres: ['war film', 'horror film']
});
await t('NOISY', 12, {
	voteAverage: 8.4,
	voteCount: 30000,
	genres: ['Drama', 'War'],
	keywords: ['vietnam war']
});

// Action films for the "less violent" rule: three that pass (PG, no violence tags), one that does not (R).
// "Less violent" fixtures: three action films that pass (G/PG/PG-13, no violence tags) and one that does not (violence tags);
// westerns have only two that pass, so the request falls back to the loose search and cannot be called verified.
for (const [i, cert] of ['PG', 'PG-13', 'G', 'PG-13'].entries()) {
	await addFilm(db, `ACT${i}`, {
		titleOriginal: `Action ${i}`,
		year: 2012 + i,
		genres: ['action film']
	});
	await t(`ACT${i}`, 20 + i, {
		voteAverage: 7,
		voteCount: 3000 - i,
		genres: ['Action'],
		certification: cert,
		keywords: i === 3 ? ['violence', 'fight'] : ['chase', 'heist']
	});
}
for (const [i, cert] of ['PG', 'PG-13', 'PG-13'].entries()) {
	await addFilm(db, `WES${i}`, {
		titleOriginal: `Western ${i}`,
		year: 2002 + i,
		genres: ['western film']
	});
	await t(`WES${i}`, 30 + i, {
		voteAverage: 7,
		voteCount: 3000 - i,
		genres: ['Western'],
		certification: cert,
		keywords: i === 2 ? ['violence', 'fight'] : ['horse', 'desert']
	});
}

describe('toRating', () => {
	it('names the provider and refuses a score with almost no votes', () => {
		expect(toRating(7.24, 1200)).toEqual({ source: 'TMDB', score: 7.2, votes: 1200 });
		expect(toRating(9.5, 2)).toBeNull();
		expect(toRating(null, 100)).toBeNull();
		expect(toRating(0, 100)).toBeNull();
	});
});

describe('ratings on summaries', () => {
	it('carry the TMDB score, vote count and age rating only while TMDB is on', async () => {
		await db.update(filmTmdb).set({ certification: 'PG-13' }).where(eq(filmTmdb.filmId, 'TW1'));
		configureProviders({ tmdb: true });
		const on = (await loadCategory(db, {}, cat('mind-bending'), NOW)).find((f) => f.id === 'TW1');
		expect(on?.rating).toEqual({ source: 'TMDB', score: 8.2, votes: 18000 });
		expect(on?.certification).toBe('PG-13');
		configureProviders({ tmdb: false });
		const flat = (await getHomeShelves(db)).flatMap((s) => s.films).find((f) => f.id === 'TW1');
		expect(flat?.rating ?? null).toBeNull();
	});
});

describe('home categories are evidence, not lists', () => {
	it('mind-bending needs two kinds of theme and real votes; a twist tag alone is not enough', async () => {
		configureProviders({ tmdb: true });
		// TW3 (9.4 from 12 voters) has the votes problem, TW4 (a twist tag only) the evidence problem.
		expect(await load('mind-bending')).toEqual(['TW1', 'TW2']);
	});
	it('horror without the supernatural drops the haunted film and the film TMDB cannot describe', async () => {
		configureProviders({ tmdb: true });
		expect(await load('horror-realistic')).toEqual(['HR1']);
	});
	it('rom-com throwbacks leave animation out and need comedy and romance as the main genres', async () => {
		configureProviders({ tmdb: true });
		expect(await load('romcoms-throwbacks')).toEqual(['RC1']);
	});
	it('new releases are the last six months; upcoming comes from the stored TMDB list and a future date', async () => {
		configureProviders({ tmdb: true });
		expect(await load('new-releases')).toEqual(['NEW1']);
		expect(await load('upcoming')).toEqual(['UP1']);
	});
	it('shows a row only when enough films qualify, so nothing is padded', async () => {
		configureProviders({ tmdb: true });
		const rows = await getHomeShelves(db);
		expect(rows.find((s) => s.id === 'mind-bending')).toBeUndefined(); // 2 films, minimum 6
	});
	it('with TMDB off no category invents evidence', async () => {
		for (const id of ['mind-bending', 'horror-realistic', 'romcoms-throwbacks', 'comfort'])
			expect(await load(id)).toEqual([]);
	});
});

describe('the assistant uses the same evidence', () => {
	const ask = (text: string, o = {}) => retrieveCandidates(db, text, o);
	const ids = (r: { candidates: { id: string }[] }) => r.candidates.map((c) => c.id);
	it('"a great plot twist" asks for the evidence and ranks established films first', async () => {
		configureProviders({ tmdb: true });
		const r = await ask('movies with a great plot twist');
		expect(ids(r)).toEqual(['TW1', 'TW4', 'TW2', 'TW3'].filter((i) => ids(r).includes(i)));
		expect(r.intent.concepts).toEqual(['plot_twist']);
		expect(ids(r)[0]).toBe('TW1');
	});
	it('"more" is an instruction: it continues the same request without repeating a film', async () => {
		configureProviders({ tmdb: true });
		const first = await ask('movies with a great plot twist');
		const next = await ask('more', { intent: first.intent, shown: ['TW1'] });
		expect(ids(next)).not.toContain('TW1');
		expect(next.intent.concepts).toEqual(['plot_twist']);
		expect(next.match.kind).not.toBe('title');
	});
	it('horror without the supernatural leaves out the film TMDB tags as haunted', async () => {
		configureProviders({ tmdb: true });
		const r = await ask('horror without supernatural elements');
		expect(ids(r)).toContain('HR1');
		expect(ids(r)).not.toContain('HR2');
	});
	it('"new releases" and "upcoming" are date windows over stored dates', async () => {
		configureProviders({ tmdb: true });
		expect(ids(await ask('upcoming movies'))).toEqual(['UP1']);
	});
});

describe('genres: TMDB decides once it has described a film', () => {
	it('does not offer a film as horror because a crowd-sourced label says so', async () => {
		configureProviders({ tmdb: true });
		const r = await retrieveCandidates(db, 'horror movies', {});
		const ids = r.candidates.map((c) => c.id);
		expect(ids).toContain('HR1');
		expect(ids).not.toContain('NOISY');
	});
	it('with TMDB off the labels are all there is, so the film is a horror film again', async () => {
		const r = await retrieveCandidates(db, 'horror movies', {});
		expect(r.candidates.map((c) => c.id)).toContain('NOISY');
	});
});

describe('claims are made per film, and for the list only when every film passed', () => {
	it('"less violent" is verified for a list of films that all passed, and each reason says why', async () => {
		configureProviders({ tmdb: true });
		const r = await retrieveCandidates(db, 'less violent action movies', {});
		expect(r.candidates.map((c) => c.id).sort()).toEqual(['ACT0', 'ACT1', 'ACT2']);
		expect(r.verified.milder).toBe(true);
		expect(r.reasons.get('ACT0')).toMatch(/PG-13 or below with no violence-related tags/);
	});
	it('a film that does not pass is never described as milder, and the list is then unverified', async () => {
		configureProviders({ tmdb: true });
		const r = await retrieveCandidates(db, 'less violent westerns', {});
		expect(r.candidates.map((c) => c.id)).toContain('WES2');
		expect(r.reasons.get('WES2') ?? '').not.toMatch(/PG-13 or below/);
		expect(r.reasons.get('WES0') ?? '').not.toMatch(/PG-13 or below/); // nothing is claimed on the loose path
		expect(r.verified.milder).toBe(false);
	});
});
