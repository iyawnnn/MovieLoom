// Movies or TV Shows, as chosen on the page: every answer holds that kind only, whatever the words say.
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleCompanion, parseCompanionBody } from '../../src/routes/api/companion/handle';
import { createDbUsageStore } from '../../src/lib/server/ai/store';
import { DEFAULT_LIMITS } from '../../src/lib/server/ai/budget';
import {
	films,
	filmTmdb,
	showDetails,
	usage,
	user,
	watchEvents
} from '../../src/lib/server/db/schema';
import { configureProviders } from '../../src/lib/server/providers';
import { testDb } from '../helpers/db';
import { addFilm } from '../catalog/seed';

const { db, close } = await testDb();
configureProviders({ tmdb: true });
afterAll(async () => {
	configureProviders({ tmdb: false });
	await close();
});
const add = async (
	id: string,
	kind: 'film' | 'show',
	titleOriginal: string,
	keywords: string[],
	genres = ['Drama']
) => {
	await addFilm(db, id, {
		titleOriginal,
		kind,
		genres: genres.map((g) => `${g.toLowerCase()} film`),
		year: 2010
	});
	await db.insert(filmTmdb).values({
		filmId: id,
		tmdbId: Number(id.replace(/\D/g, '')) + (kind === 'show' ? 5000 : 0),
		overview: `A ${genres[0]} about ${keywords.join(' and ')}.`,
		genres,
		keywords,
		voteCount: 900,
		voteAverage: 7.5
	} as typeof filmTmdb.$inferInsert);
};
const lab = ['desert laboratory', 'chemistry teacher', 'drug empire'];
await add('S1', 'show', 'Glass Desert', lab, ['Crime']);
await add('S2', 'show', 'Salt Road', ['desert laboratory', 'smuggling'], ['Crime']);
await add('S3', 'show', 'Tide House', ['grief', 'lighthouse']);
for (let i = 1; i <= 9; i++)
	await add(`F${i}`, 'film', `Dry Creek ${i}`, ['drug empire', 'chemistry teacher'], ['Crime']);
await add('F20', 'film', 'Slow Tide', ['grief', 'lighthouse']);
await add('F21', 'film', 'Loud Party', ['wedding', 'nightclub'], ['Comedy']);

const aiCalls = vi.fn();
type Reply = Awaited<ReturnType<typeof handleCompanion>>;
/** A model that names `picks`, or the first six titles it is given. */
const env = (picks?: string[], status = 200) => ({
	db,
	store: createDbUsageStore(db),
	limits: { ...DEFAULT_LIMITS },
	accountId: 'a',
	token: 't',
	ipSecret: 's',
	semantic: () => Promise.resolve(null),
	fetch: ((_: string, init: RequestInit) => {
		aiCalls();
		const body = JSON.parse(init.body as string) as {
			response_format: {
				json_schema: {
					properties: { picks: { items: { properties: { id: { enum: string[] } } } } };
				};
			};
		};
		const all = body.response_format.json_schema.properties.picks.items.properties.id.enum;
		const response = {
			reply: 'Crime stories with a teacher at the centre.',
			picks: (picks ?? all.slice(0, 6)).map((id) => ({ id })),
			not_found: false
		};
		return Promise.resolve(
			new Response(
				JSON.stringify({
					result: { response, usage: { prompt_tokens: 10, completion_tokens: 10 } }
				}),
				{ status }
			)
		);
	}) as unknown as typeof fetch
});
const ask = (
	message: string,
	mode: 'film' | 'show',
	o: { shown?: string[]; intent?: unknown; userId?: string; env?: ReturnType<typeof env> } = {}
) =>
	handleCompanion(o.env ?? env(), {
		body: { message, mode, shown: o.shown ?? [], intent: o.intent ?? {} },
		ip: '203.0.113.5',
		userId: o.userId
	});
const ids = (r: Reply) => r.picks.map((p) => p.film.id);
const kinds = (r: Reply) => [...new Set(r.picks.map((p) => p.film.kind))];
beforeEach(async () => {
	await db.delete(usage);
	aiCalls.mockClear();
});

describe('the selected mode', () => {
	it('is validated like every other field', () => {
		expect(parseCompanionBody({ message: 'hi', mode: 'show' }).mode).toBe('show');
		expect(() => parseCompanionBody({ message: 'hi', mode: 'all' })).toThrow();
	});
	it.each(['crime', 'something like Glass Desert', 'recommend something to watch', 'about grief'])(
		'"%s" gives films in Movies and shows in TV Shows',
		async (q) => {
			expect(kinds(await ask(q, 'film'))).toEqual(['film']);
			expect(kinds(await ask(q, 'show'))).toEqual(['show']);
		}
	);
	it('takes a show as the reference for films, and never offers the reference', async () => {
		const r = await ask('movies similar to Glass Desert', 'film');
		expect(r.intent).toMatchObject({ anchor: 'Glass Desert', anchorId: 'S1', medium: 'film' });
		expect(ids(r).every((id) => /^F\d$/.test(id))).toBe(true);
	});
	it('offers to switch when the other kind is asked for, without searching or spending a turn', async () => {
		for (const [q, mode, to] of [
			['a crime series with three seasons', 'film', 'show'],
			['recommend a movie about grief', 'show', 'film'],
			['Glass Desert', 'film', 'show']
		] as const) {
			const r = await ask(q, mode);
			expect(r, q).toMatchObject({ picks: [], switchTo: to });
			expect(r.reply).toContain(to === 'show' ? 'Switch to TV Shows' : 'Switch to Movies');
		}
		expect(aiCalls).not.toHaveBeenCalled();
	});
	it('carries the subject into the other mode and drops limits only the first one had', async () => {
		const first = await ask('shows about grief with one season', 'show');
		const r = await ask('something like that', 'film', { intent: first.intent });
		expect(r.intent).toMatchObject({ medium: 'film' });
		expect(r.intent).not.toHaveProperty('maxSeasons');
		expect(kinds(r)).toEqual(['film']);
	});
});

describe('follow-ups', () => {
	it('keep the title the conversation is about', async () => {
		const first = await ask('movies like Glass Desert', 'film');
		const r = await ask("something I haven't watched yet", 'film', {
			intent: first.intent,
			shown: ids(first)
		});
		expect(r.intent).toMatchObject({ anchorId: 'S1' });
		expect(r.reply).toContain('signed in');
		expect(r.reply).not.toMatch(/could not check/);
		expect(ids(r).some((id) => ids(first).includes(id))).toBe(false);
	});
	it('a new request drops it', async () => {
		const first = await ask('movies like Glass Desert', 'film');
		const r = await ask('movies about grief', 'film', { intent: first.intent });
		expect(r.intent).not.toHaveProperty('anchorId');
		expect(ids(r)).toEqual(['F20']);
	});
	it('show more brings the rest without repeats, a rejected title or an AI turn', async () => {
		const first = await ask('movies like Glass Desert', 'film', {
			env: env(['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7'])
		});
		expect(ids(first)).toEqual(['F1', 'F2', 'F3', 'F4', 'F5', 'F6']);
		expect(first.hasMore).toBe(true);
		expect(first.intent?.skip).toEqual(expect.arrayContaining(['F8', 'F9']));
		aiCalls.mockClear();
		const more = await ask('movies like Glass Desert, more', 'film', {
			intent: first.intent,
			shown: ids(first)
		});
		expect(ids(more)).toEqual(['F7']);
		const done = await ask('movies like Glass Desert, more', 'film', {
			intent: more.intent,
			shown: [...ids(first), 'F7']
		});
		expect(done).toMatchObject({
			picks: [],
			reply: 'That is every match in the MovieLoom catalog.'
		});
		expect(aiCalls).not.toHaveBeenCalled();
	});
});

describe('the answer', () => {
	it('shows fewer picks rather than filling up with weak ones', async () => {
		const r = await ask('movies like Glass Desert', 'film', { env: env(['F2', 'F4']) });
		expect(ids(r)).toEqual(['F2', 'F4']);
	});
	it('leaves out what the viewer has watched', async () => {
		await db.insert(user).values({
			id: 'viewer',
			name: 'V',
			email: 'v@example.test'
		} as typeof user.$inferInsert);
		await db
			.insert(watchEvents)
			.values(['F1', 'F2'].map((filmId) => ({ userId: 'viewer', filmId })));
		const r = await ask("crime movies, but exclude the ones I've already watched", 'film', {
			userId: 'viewer'
		});
		expect(r.picks.length).toBeGreaterThan(0);
		expect(ids(r)).not.toContain('F1');
		expect(ids(r)).not.toContain('F2');
	});
	it('offers what is not out yet only when asked for it', async () => {
		await db.update(films).set({ releaseDate: '2999-01-01' }).where(eq(films.id, 'F9'));
		const r = await ask('movies like Glass Desert', 'film', { env: env(undefined, 500) });
		const more = await ask('movies like Glass Desert, more', 'film', {
			intent: r.intent,
			shown: ids(r)
		});
		expect([...ids(r), ...ids(more)]).not.toContain('F9');
		expect(ids(await ask('upcoming crime movies', 'film'))).toEqual(['F9']);
		await db.update(films).set({ releaseDate: null }).where(eq(films.id, 'F9'));
	});
	it('says a title is unavailable, and still answers in the right kind when the model is down', async () => {
		expect(await ask('movies like Paper Knives', 'film')).toMatchObject({
			picks: [],
			reply: 'I couldn\'t find "Paper Knives" in the MovieLoom catalog.'
		});
		const down = await ask('shows like Glass Desert', 'show', { env: env(undefined, 500) });
		expect(down.mode).toBe('fallback');
		expect(ids(down)).toEqual(['S2']);
	});
});

describe('"shorter" and "longer"', () => {
	const runs: [string, number, number, number | null][] = [
		// id, seasons, episodes, minutes of one episode
		['S1', 5, 60, 50],
		['S2', 6, 63, 50],
		['S4', 3, 30, 50],
		['S5', 1, 8, 60],
		['S6', 5, 44, 90], // fewer episodes, more hours
		['S7', 2, 16, null],
		['S8', 9, 180, 22],
		['S9', 9, 40, 22] // fewer episodes over more seasons
	];
	const shorterOnes = ['S4', 'S5', 'S7'];
	beforeAll(async () => {
		for (const id of ['S4', 'S5', 'S6', 'S7', 'S8', 'S9'])
			await add(id, 'show', `Salt Road ${id}`, ['desert laboratory', 'smuggling'], ['Crime']);
		for (const [filmId, seasons, episodes, runtime] of runs) {
			const row = { seasons, episodes, ended: filmId !== 'S5' };
			await db
				.insert(showDetails)
				.values({ filmId, ...row })
				.onConflictDoUpdate({ target: showDetails.filmId, set: row });
			await db.update(films).set({ runtime }).where(eq(films.id, filmId));
		}
		for (let i = 1; i <= 9; i++)
			await db
				.update(films)
				.set({ runtime: 80 + i * 10 })
				.where(eq(films.id, `F${i}`));
	});
	it.each([
		'shows like Glass Desert but shorter',
		'crime shows shorter than Glass Desert',
		'parang Glass Desert pero mas maikli'
	])('"%s" gives only shows with a shorter run, and says what it measured', async (q) => {
		const r = await ask(q, 'show');
		expect(ids(r).sort()).toEqual(shorterOnes);
		expect(r.reply).toContain('Glass Desert has 60 episodes, so each of these has at most 45.');
	});
	it('counts seasons or episodes when those are named, and reads "longer" the other way', async () => {
		const fewer = await ask('shows like Glass Desert with fewer seasons', 'show');
		expect(ids(fewer).sort()).toEqual(shorterOnes);
		const longer = await ask('shows like Glass Desert but longer', 'show');
		expect(ids(longer)).toEqual(['S8']);
	});
	it('keeps the limit through more and other refinements, without tightening it', async () => {
		const first = await ask('shows like Glass Desert but shorter', 'show');
		expect(first.intent).toMatchObject({ maxEpisodes: 45, maxSeasons: 5, maxTotal: 2250 });
		const more = await ask('shows like Glass Desert but shorter, more', 'show', {
			intent: first.intent,
			shown: ['S5']
		});
		expect(more.intent).toMatchObject({ maxEpisodes: 45 });
		expect(ids(more).every((id) => shorterOnes.includes(id))).toBe(true);
		const ended = await ask('ones that have already ended', 'show', { intent: first.intent });
		expect(ended.intent).toMatchObject({ maxEpisodes: 45, ended: true });
		expect(ids(ended).sort()).toEqual(['S4', 'S7']);
	});
	it('measures a bare "shorter" against what was shown, and drops it with the mode', async () => {
		const first = await ask('shows like Glass Desert', 'show');
		const r = await ask('something shorter', 'show', { intent: first.intent, shown: ['S1', 'S2'] });
		expect(ids(r).sort()).toEqual(shorterOnes);
		const film = await ask('something like that', 'film', { intent: r.intent });
		expect(film.intent).not.toHaveProperty('maxEpisodes');
		expect(film.intent).not.toHaveProperty('maxTotal');
	});
	it('holds films to their running time, and never measures them by a show', async () => {
		const first = await ask('crime movies', 'film');
		const r = await ask('something shorter', 'film', { intent: first.intent, shown: ['F3', 'F4'] });
		expect(r.intent).toMatchObject({ maxRuntime: 99 });
		expect(ids(r)).toEqual(['F1']);
		const fromShow = await ask('movies like Glass Desert but shorter', 'film');
		expect(fromShow.intent).not.toHaveProperty('maxRuntime');
		expect(kinds(fromShow)).toEqual(['film']);
	});
	it('says so when there is nothing reliable to measure against', async () => {
		await db
			.update(showDetails)
			.set({ episodes: 0, seasons: 0 })
			.where(eq(showDetails.filmId, 'S1'));
		const r = await ask('shows like Glass Desert but shorter', 'show');
		expect(r.reply).toContain('no reliable length');
	});
});
