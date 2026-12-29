// A refinement keeps what the first request was about. Seen live: "like X but shorter", then "Yung mas maikli, maximum 2 seasons,
// no true crime" answered with superhero shows, one season at most, under a sentence about crime and drugs.
import { eq } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { handleCompanion } from '../../src/routes/api/companion/handle';
import { withoutClaims, type Candidate } from '../../src/lib/server/ai/companion';
import { DEFAULT_LIMITS } from '../../src/lib/server/ai/budget';
import { createDbUsageStore } from '../../src/lib/server/ai/store';
import { films, filmTmdb, showDetails } from '../../src/lib/server/db/schema';
import { configureProviders } from '../../src/lib/server/providers';
import { extractExclusions } from '../../src/lib/server/reco/exclusions';
import { parseQuery, sanitizeFilter } from '../../src/lib/server/reco/parse';
import { addFilm } from '../catalog/seed';
import { testDb } from '../helpers/db';

const { db, close } = await testDb();
configureProviders({ tmdb: true });
afterAll(async () => {
	configureProviders({ tmdb: false });
	await close();
});

let n = 0;
const add = async (
	id: string,
	kind: 'film' | 'show',
	genres: string[],
	keywords: string[],
	seasons = 1,
	episodes = 8
) => {
	await addFilm(db, id, {
		titleOriginal: id === 'REF' ? 'Glass Desert' : `Title ${id}`,
		kind,
		genres: genres.map((g) => `${g.toLowerCase()} film`),
		year: 2010
	});
	await db.insert(filmTmdb).values({
		filmId: id,
		tmdbId: ++n,
		overview: `A story about ${keywords.join(' and ')}.`,
		genres,
		keywords,
		voteCount: 900,
		voteAverage: 7.5
	} as typeof filmTmdb.$inferInsert);
	if (kind === 'show') await db.insert(showDetails).values({ filmId: id, seasons, episodes });
};
const crime = ['Crime', 'Drama'];
await add('REF', 'show', crime, ['drug empire', 'chemistry teacher', 'cartel'], 5, 60);
// The closest shows of all, too long for the refinement: they set the bar a short one has to reach.
for (let i = 0; i < 40; i++) await add(`LONG${i}`, 'show', crime, ['cartel', 'police'], 4, 40);
await add('TWO', 'show', crime, ['drug empire', 'smuggling'], 2, 20);
await add('ONE', 'show', crime, ['cartel', 'border town'], 1, 8);
await add('REAL', 'show', crime, ['cartel', 'drug empire', 'based on true story'], 1, 8);
// One tag in common, and nothing else.
for (let i = 0; i < 6; i++)
	await add(`HERO${i}`, 'show', ['Action', 'Drama'], ['superhero', 'cartel'], 1, 6);
for (let i = 0; i < 4; i++) await add(`F${i}`, 'film', crime, ['drug empire', 'cartel']);
await add('FREAL', 'film', crime, ['drug empire', 'cartel', 'based on true story']);

type Reply = Awaited<ReturnType<typeof handleCompanion>>;
/** The catalog alone answers: no model, no embeddings. */
const ask = (message: string, mode: 'film' | 'show', before?: Reply) =>
	handleCompanion(
		{
			db,
			store: createDbUsageStore(db),
			limits: DEFAULT_LIMITS,
			ipSecret: 's',
			fetch: () => Promise.reject(new Error('no network'))
		},
		{
			body: {
				message,
				mode,
				shown: before?.picks.map((p) => p.film.id) ?? [],
				intent: before?.intent ?? {}
			},
			ip: '203.0.113.5'
		}
	);
const ids = (r: Reply) => r.picks.map((p) => p.film.id).sort();
const FIRST = 'Shows like Glass Desert but shorter';
const REFINE = 'Yung mas maikli, maximum 2 seasons, no true crime';

describe('a refinement in Taglish', () => {
	it('stays with the title, and offers fewer shows rather than unrelated ones', async () => {
		const r = await ask(REFINE, 'show', await ask(FIRST, 'show'));
		expect(r.intent).toMatchObject({ anchorId: 'REF', medium: 'show' });
		expect(ids(r)).toEqual(['ONE', 'TWO']);
	});
	it('takes the number that was said, and keeps the ceilings from before', async () => {
		const first = await ask(FIRST, 'show');
		expect(first.intent).toMatchObject({ maxEpisodes: 45 });
		const r = await ask(REFINE, 'show', first);
		expect(r.intent).toMatchObject({ maxSeasons: 2, maxEpisodes: 45 });
		const wider = await ask('actually up to 6 seasons', 'show', r);
		expect(wider.intent).toMatchObject({ maxSeasons: 6 });
		expect(wider.intent).not.toHaveProperty('maxEpisodes');
		const one = await ask('shows like Glass Desert but shorter, at most 1 season', 'show');
		expect(one.intent).toMatchObject({ maxSeasons: 1, maxEpisodes: 45 });
	});
	it('does not take "mas maikli" for a story', async () => {
		const r = await ask(REFINE, 'show', await ask(FIRST, 'show'));
		expect(r.intent).not.toHaveProperty('query');
	});
	it('judges an older era among its own titles', async () => {
		await db.update(films).set({ year: 1995 }).where(eq(films.id, 'HERO0'));
		const r = await ask('only from the 90s', 'show', await ask('shows like Glass Desert', 'show'));
		expect(ids(r)).toEqual(['HERO0']);
	});
	it('keeps the title and what was ruled out when the mode changes, and drops the seasons', async () => {
		const shows = await ask(REFINE, 'show', await ask(FIRST, 'show'));
		for (const q of ['movies naman', 'movies naman, ganun pa rin', 'mga pelikulang ganyan']) {
			const r = await ask(q, 'film', shows);
			expect(r.intent, q).toMatchObject({ anchorId: 'REF', medium: 'film' });
			expect(r.intent?.excludeGenres, q).toEqual(['true crime']);
			expect(r.intent, q).not.toHaveProperty('maxSeasons');
			expect(ids(r), q).toEqual(['F0', 'F1', 'F2', 'F3']);
		}
	});
	it('reads "parang ganyan pero tapos na" as like that, but over', async () => {
		const first = await ask('shows like Glass Desert', 'show');
		const r = await ask('parang ganyan pero tapos na, at most 2 seasons', 'show', first);
		expect(r.intent).toMatchObject({ anchorId: 'REF', maxSeasons: 2, ended: true });
		const english = await ask('something like that but at most 2 seasons', 'show', first);
		expect(english.intent).toMatchObject({ anchorId: 'REF', maxSeasons: 2 });
	});
});

describe('"no true crime"', () => {
	it('rules out real cases, not crime stories or the word "true"', () => {
		for (const q of ['no true crime', 'walang true crime', 'without true-crime stories']) {
			const f = parseQuery(q);
			expect(f.excludeGenres, q).toEqual(['true crime']);
			expect(f.excludeTerms, q).toBeUndefined();
			expect(sanitizeFilter(f).excludeGenres, q).toEqual(['true crime']);
		}
		expect(extractExclusions('no crime').terms).toEqual(['crime']);
		expect(parseQuery('true crime shows').genres).toEqual(['crime']);
		expect(extractExclusions('no true crime or Hugh Grant').terms).toEqual(['hugh grant']);
	});
	it('leaves fiction in a crime search', async () => {
		const r = await ask('crime movies, no true crime', 'film');
		expect(ids(r)).toEqual(['F0', 'F1', 'F2', 'F3']);
	});
});

describe('the sentence above the picks', () => {
	const hero: Candidate = {
		id: 'h',
		kind: 'show',
		title: 'Archer',
		altTitles: [],
		year: 2021,
		genres: ['action film', 'drama film'],
		directors: [],
		themes: ['superhero', 'conflict']
	};
	const say = (reply: string, before: string[] = []) =>
		(
			withoutClaims(
				{ reply, picks: [{ id: 'h' }], not_found: false },
				[hero],
				'mas maikli',
				undefined,
				{ kind: 'anchor', title: 'Glass Desert' },
				before
			) as { reply: string }
		).reply;
	const template = 'Here are TV shows from the MovieLoom catalog related to Glass Desert.';
	it('does not repeat a genre or theme of the last answer that these picks do not have', () => {
		expect(say('These shows share the crime genre.')).toBe(template);
		expect(say('They deal with drugs and addiction.', ['Dark tales of drugs.'])).toBe(template);
	});
	it('does not call shared what a single pick has', () => {
		const row = (id: string, themes: string[]) => ({ ...hero, id, themes });
		const rows = [row('a', ['cartel', 'police']), row('b', ['cartel']), row('c', ['stalker'])];
		const line = (reply: string) =>
			withoutClaims(
				{ reply, picks: rows.map(({ id }) => ({ id })), not_found: false },
				rows,
				'x',
				undefined,
				{
					kind: 'anchor',
					title: 'Glass Desert'
				}
			) as { reply: string };
		expect(line('They share themes of cartel and stalker.').reply).toBe(template);
		expect(line('They share the theme of cartel life.').reply).toContain('cartel life');
	});
	it('keeps what the picks do show, and words nothing contradicts', () => {
		for (const s of ['Superhero dramas full of conflict.', 'Tense stories with a sharp lead.'])
			expect(say(s, ['Tense dramas about conflict.'])).toBe(s);
		const named = 'Superhero dramas closest to Glass Desert.';
		expect(say(named, ['Dramas like Glass Desert.'])).toBe(named);
	});
});
