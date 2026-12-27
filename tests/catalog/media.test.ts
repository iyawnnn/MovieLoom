// Films and shows share one catalog. A list asked for films must never hold a show, and a film and a show that share a
// title or a TMDB number must stay two records.
import { afterAll, describe, expect, it } from 'vitest';
import {
	browseFilms,
	getFilm,
	getHomeRows,
	homeOrder,
	searchAll,
	searchFacets,
	searchFilms
} from '../../src/lib/server/catalog';
import { retrieveCandidates } from '../../src/lib/server/ai/retrieve';
import { CATEGORIES } from '../../src/lib/server/discover/categories';
import { configureProviders } from '../../src/lib/server/providers';
import { discoverList, filmTmdb, showDetails } from '../../src/lib/server/db/schema';
import { GET as browse } from '../../src/routes/browse/+server';
import { titleHref } from '../../src/lib/media';
import type { MediaScope } from '../../src/lib/types';
import { testDb } from '../helpers/db';
import { addCredit, addFilm, addPerson } from './seed';

const { db, close } = await testDb();
afterAll(async () => {
	configureProviders({ tmdb: false });
	await close();
});
configureProviders({ tmdb: true });

await addPerson(db, 'P1', 'Maker One');
// The same TMDB number, title and year on both sides.
await addFilm(db, 'T100', {
	titleOriginal: 'Twin Harbor',
	year: 2015,
	tmdbId: 100,
	genres: ['Crime']
});
await addFilm(db, 'TV100', {
	titleOriginal: 'Twin Harbor',
	year: 2015,
	tmdbTvId: 100,
	kind: 'show',
	genres: ['Crime']
});
await db
	.insert(showDetails)
	.values({ filmId: 'TV100', seasons: 1, episodes: 6, mini: true, ended: true });
for (let i = 1; i <= 6; i++) {
	await addFilm(db, `T${i}`, {
		titleOriginal: `Quiet Film ${i}`,
		year: 1990 + i,
		genres: ['Crime']
	});
	await addFilm(db, `TV${i}`, {
		titleOriginal: `Quiet Show ${i}`,
		year: 1990 + i,
		kind: 'show',
		genres: ['Crime']
	});
	await db
		.insert(showDetails)
		.values({ filmId: `TV${i}`, seasons: i, episodes: i * 8, ended: i % 2 === 0 });
}
for (const kind of ['film', 'show'] as const)
	for (let i = 1; i <= 6; i++) {
		const filmId = `${kind === 'show' ? 'TV' : 'T'}${i}`;
		await db.insert(filmTmdb).values({
			filmId,
			tmdbId: i,
			voteAverage: 8,
			voteCount: 5000,
			popularity: 50 - i,
			genres: ['Crime']
		});
		await db
			.insert(discoverList)
			.values({ list: kind === 'show' ? 'tv_trending' : 'trending', filmId, rank: i });
	}
await addCredit(db, 'T1', 'P1', 'director');

/** Every row that may stand on a page of this kind; the others are fixed to one kind and chosen by homeOrder. */
const rowsFor = (kind: MediaScope) =>
	CATEGORIES.filter((c) => !c.kind || kind === 'all' || c.kind === kind).map((c) => c.id);
const kinds = (list: { kind: string }[]) => [...new Set(list.map((f) => f.kind))].sort();
const ask = async (q: string, o = {}) => (await retrieveCandidates(db, q, o)).candidates;

describe('two records, two addresses', () => {
	it('keeps a film and a show with one TMDB number apart', async () => {
		const [film, show] = [await getFilm(db, 'T100'), await getFilm(db, 'TV100')];
		expect([film?.kind, show?.kind]).toEqual(['film', 'show']);
		expect([film?.show, show?.show?.episodes]).toEqual([null, 6]);
		expect([titleHref(film!), titleHref(show!)]).toEqual(['/film/T100', '/tv/TV100']);
	});
	it('moves /browse to /discover with its filters', () => {
		const url = new URL('https://x.test/browse?genre=Crime&page=2');
		expect(() => browse({ url } as never)).toThrow(
			expect.objectContaining({ status: 308, location: '/discover?genre=Crime&page=2' })
		);
	});
});

describe('every list holds only what was asked for', () => {
	it('films when nothing is said', async () => {
		expect(kinds((await browseFilms(db, {})).films)).toEqual(['film']);
		expect(kinds(await searchFilms(db, 'quiet'))).toEqual(['film']);
		expect(
			kinds((await getHomeRows(db, {}, rowsFor('film'), 0, 99)).shelves.flatMap((s) => s.films))
		).toEqual(['film']);
	});
	it('films, shows or both when it is', async () => {
		for (const [kind, want] of [
			['film', ['film']],
			['show', ['show']],
			['all', ['film', 'show']]
		] as const) {
			expect(kinds((await browseFilms(db, { kind })).films)).toEqual(want);
			expect(kinds((await searchAll(db, 'quiet', { kind })).films)).toEqual(want);
			const rows = await getHomeRows(db, { kind }, rowsFor(kind), 0, 99);
			expect(rows.shelves.length).toBeGreaterThan(0);
			for (const f of rows.shelves.flatMap((s) => s.films)) expect(want).toContain(f.kind);
		}
	});
	it('never picks a row of the other kind for a page', () => {
		for (const day of ['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04'])
			for (const kind of ['film', 'show'] as const)
				for (const id of homeOrder(null, day, kind)) expect(rowsFor(kind)).toContain(id);
	});
	it('counts search filters for that kind only', async () => {
		const count = async (kind: 'film' | 'all') =>
			(await searchFacets(db, 'quiet', { kind })).decades.reduce((n, d) => n + d.count, 0);
		expect([await count('film'), await count('all')]).toEqual([6, 12]);
	});
});

describe('Ask filters by kind before anything is ranked', () => {
	it('gives films, shows or both', async () => {
		expect(kinds((await ask('crime movies')).map((c) => ({ kind: c.kind ?? 'film' })))).toEqual([
			'film'
		]);
		expect(kinds((await ask('crime tv shows')).map((c) => ({ kind: c.kind! })))).toEqual(['show']);
		expect(kinds((await ask('crime')).map((c) => ({ kind: c.kind ?? 'film' })))).toEqual([
			'film',
			'show'
		]);
	});
	it('honours seasons, miniseries and a finished run', async () => {
		const ids = async (q: string) => (await ask(q)).map((c) => c.id).sort();
		expect(await ids('crime shows with at least 5 seasons')).toEqual(['TV5', 'TV6']);
		expect(await ids('crime miniseries')).toEqual(['TV100']);
		expect(await ids('finished crime series')).toEqual(['TV100', 'TV2', 'TV4', 'TV6']);
		expect(await ids('crime series with under 10 episodes')).toEqual(['TV1', 'TV100']);
	});
	it('keeps the kind in a follow-up and changes it when told', async () => {
		const first = await retrieveCandidates(db, 'crime tv shows', {});
		const intent = first.intent;
		const more = await ask('something older', {
			intent,
			lastYears: [1996],
			previousText: 'crime tv shows'
		});
		expect(more.length).toBeGreaterThan(0);
		expect(more.every((c) => c.kind === 'show')).toBe(true);
		const films = await ask('what about movies?', { intent, previousText: 'crime tv shows' });
		expect(films.length).toBeGreaterThan(0);
		expect(films.every((c) => c.kind !== 'show')).toBe(true);
	});
	it('prefers the namesake of the kind asked for', async () => {
		const title = async (q: string) => (await retrieveCandidates(db, q, {})).match;
		expect(await title('shows like Twin Harbor')).toMatchObject({ kind: 'anchor' });
		expect((await ask('shows like Twin Harbor')).map((c) => c.id)).not.toContain('TV100');
		expect((await ask('movies like Twin Harbor')).map((c) => c.id)).not.toContain('T100');
	});
});
