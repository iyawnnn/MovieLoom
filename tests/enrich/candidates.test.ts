import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, expect, it } from 'vitest';
import * as s from '../../src/lib/server/db/schema';
import {
	checkImported,
	pickCandidates,
	readCandidates,
	type Source
} from '../../src/lib/server/enrich/candidates';
import { rank, roadmapCsv, type Evidence } from '../../src/lib/server/enrich/roadmap';
import type { TmdbDetails, TmdbListItem } from '../../src/lib/server/enrich/tmdb';
import { importOne } from '../../src/lib/server/enrich/tmdb-discover';
import { syncCollections } from '../../src/lib/server/enrich/collections-run';
import { showParts, type TmdbShow } from '../../src/lib/server/enrich/tmdb-show';
import { loadFranchise, validateFranchise } from '../../src/lib/server/franchise/import';
import { testDb } from '../helpers/db';

const { db, close } = await testDb();
afterAll(close);
beforeEach(async () => {
	await db.delete(s.films);
});

const now = new Date('2026-12-29T00:00:00Z');
const item = (id: number, votes = 5000): TmdbListItem => ({
	id,
	title: `Title ${id}`,
	release_date: '2021-07-02',
	vote_count: votes
});
const det = (id: number, over: Partial<TmdbDetails> = {}): TmdbDetails => ({
	id,
	title: `Title ${id}`,
	original_title: `Title ${id}`,
	original_language: 'en',
	release_date: '2021-07-02',
	overview: 'A town with a secret.',
	vote_count: 5000,
	popularity: 40,
	genres: [{ id: 27, name: 'Horror' }],
	keywords: { keywords: [{ id: 1, name: 'curse' }] },
	poster_path: `/p${id}.jpg`,
	backdrop_path: `/b${id}.jpg`,
	credits: {
		cast: [{ id: 1, name: 'Ann Actor', character: 'Dana', profile_path: '/a1.jpg' }],
		crew: [{ id: 9, name: 'Dee Director', job: 'Director' }]
	},
	external_ids: { imdb_id: `tt90000${id}`, wikidata_id: `Q90${id}` },
	...over
});
const source = (
	list: string,
	share: number,
	items: TmdbListItem[],
	over: Partial<Source> = {}
): Source => ({
	list,
	kind: 'film',
	share,
	votes: 100,
	page: (n: number) => Promise.resolve(n === 1 ? items : null),
	...over
});
const reader =
	(byId: Record<number, TmdbDetails> = {}) =>
	(_kind: string, id: number) =>
		Promise.resolve({ kind: 'found' as const, movie: byId[id] ?? det(id) });

it('gives each list its share, fills the rest from the general list and never offers a held title', async () => {
	const { picks, left } = await pickCandidates(
		reader({ 14: det(14, { external_ids: { imdb_id: 'tt77', wikidata_id: null } }) }),
		[
			source('gaps', 2, [item(10), item(11), item(12), item(13)]),
			source('weak', 5, [item(20, 50)]),
			source('general', 0, [item(10), item(14), item(12), item(13), item(15)], { rest: true })
		],
		new Set(['film:11', 'show:12', 'tt77']),
		4,
		now
	);
	expect(picks.map((p) => [p.list, p.tmdbId])).toEqual([
		['gaps', 10],
		['gaps', 12], // held only as a show: the number means nothing without the kind
		['general', 13],
		['general', 15]
	]);
	expect(left).toEqual([
		expect.objectContaining({ tmdbId: 14, reason: 'already held, without its TMDB number' })
	]);
});

it('leaves out what the shelves could not show, and never names an adult title', async () => {
	const { picks, left } = await pickCandidates(
		reader({
			1: det(1, { adult: true }),
			2: det(2, { keywords: { keywords: [{ id: 1, name: 'softcore' }] } }),
			3: det(3, { vote_count: 150, popularity: 1 }),
			4: det(4, { poster_path: null }),
			5: det(5, { credits: { cast: [] } })
		}),
		[
			source(
				'l',
				9,
				[1, 2, 3, 4, 5].map((n) => item(n))
			)
		],
		new Set(),
		9,
		now
	);
	expect(picks).toEqual([]);
	expect(left.map((l) => [l.title, l.reason])).toEqual([
		['', 'adult'],
		['', 'adult'],
		['Title 3', 'would be in search only: too little evidence for the shelves'],
		['Title 4', 'no poster or no overview'],
		['Title 5', 'no cast']
	]);
});

it('stops the plan at a rate limit instead of offering a partial one', async () => {
	await expect(
		pickCandidates(
			() => Promise.resolve({ kind: 'rate_limited' }),
			[source('l', 1, [item(1)])],
			new Set(),
			1,
			now
		)
	).rejects.toThrow('rate limit');
});

it('reads back exactly the rows left in the approved file', () => {
	const file = '\ufeffmedia_type,tmdb_id,list\r\nfilm,1,a\r\nshow,1,"x, y"\r\nfilm,1,b\r\n';
	expect(readCandidates(file)).toEqual([
		{ kind: 'film', tmdbId: 1 },
		{ kind: 'show', tmdbId: 1 }
	]);
	expect(() => readCandidates('media_type,tmdb_id\nfilm,x')).toThrow('row 2');
	expect(() => readCandidates('title,year\nX,2000')).toThrow('not a candidates.csv');
});

it('carries an approved film and show through to credits, characters, artwork, collection and franchise', async () => {
	const film = det(30, { belongs_to_collection: { id: 500, name: 'Town Collection' } });
	const tv: TmdbShow = { id: 30, name: 'Town: The Series', seasons: [] };
	const read = (kind: string, id: number) =>
		Promise.resolve(
			kind === 'show'
				? {
						kind: 'found' as const,
						movie: det(id, {
							title: 'Town: The Series',
							external_ids: { imdb_id: 'tt9111', wikidata_id: 'Q9111' }
						}),
						show: showParts(tv)
					}
				: { kind: 'found' as const, movie: film }
		);
	const plan = await pickCandidates(
		read,
		[source('films', 1, [item(30)]), source('shows', 1, [item(30)], { kind: 'show' })],
		new Set(),
		2,
		now
	);
	const e: Evidence = {
		origins: new Map(),
		services: new Set(),
		gaps: new Set(),
		named: new Map(),
		mostWatched: new Set(),
		philippines: new Map(),
		now
	};
	const approved = readCandidates(roadmapCsv(rank(plan.picks, e), [], e, 500, 1).all);
	expect(approved).toHaveLength(2);
	for (const { kind, tmdbId } of approved)
		expect(
			await importOne(db, { tmdb: { details: (id) => read(kind, id) }, now: () => now }, tmdbId)
		).toMatchObject({ kind: 'ok', created: true });

	const held = await db.select().from(s.films).orderBy(s.films.id);
	expect(held.map((f) => [f.id, f.kind, f.tier])).toEqual([
		['Q9030', 'film', 'A'],
		['Q9111', 'show', 'A']
	]);
	for (const { id } of held) {
		const [t] = await db.select().from(s.filmTmdb).where(eq(s.filmTmdb.filmId, id));
		// What the embedding job reads, and what character questions are answered from.
		expect(t).toMatchObject({ overview: 'A town with a secret.', keywords: ['curse'] });
		expect(t.extras).toMatchObject({
			cast: [{ name: 'Ann Actor', character: 'Dana', profile: '/a1.jpg' }]
		});
		const art = await db.select().from(s.images).where(eq(s.images.filmId, id));
		expect(art.map((a) => a.kind).sort()).toEqual(['backdrop', 'poster']);
		const credits = await db.select().from(s.credits).where(eq(s.credits.filmId, id));
		expect(credits.map((c) => c.role)).toContain('cast');
	}

	await syncCollections(
		db,
		{
			tmdb: {
				collection: (id: number) =>
					Promise.resolve({
						kind: 'found' as const,
						collection: { id, name: 'Town Collection', parts: [item(30), item(31)] }
					}),
				details: () => Promise.reject(new Error('nobody approved the other film'))
			},
			now: () => now
		},
		{ max: 10, maxImports: 0 }
	);
	expect(await db.select().from(s.collectionMembers)).toHaveLength(2);
	expect(await db.select().from(s.films)).toHaveLength(2);

	const { file } = validateFranchise({
		slug: 'town',
		name: 'Town',
		kind: 'franchise',
		description: 'Test data.',
		sources: [{ id: 's1', url: 'https://example.test/', accessed: '2026-12-29' }],
		entries: [
			{ title: 'Title 30', year: 2021, type: 'film', qid: 'Q9030' },
			{ title: 'Town: The Series', year: 2021, type: 'tv', qid: 'Q9111' }
		]
	});
	expect(await loadFranchise(db, file!)).toMatchObject({ matchedFilms: 1, matchedShows: 1 });
});

it('names what an import left incomplete, and nothing for a complete title', async () => {
	const add = (id: string, tmdbId: number, over: Partial<typeof s.films.$inferInsert> = {}) =>
		db.insert(s.films).values({
			id,
			titleOriginal: id,
			searchText: id.toLowerCase(),
			year: 2020,
			tier: 'A',
			tmdbId,
			...over
		});
	await add('Q901', 901);
	await add('Q902', 902, { tier: 'B' });
	await add('Q903', 903, { searchText: 'q902' });
	await db.insert(s.images).values({
		filmId: 'Q901',
		kind: 'poster',
		provider: 'tmdb',
		sourceUrl: 'https://image.tmdb.org/t/p/w500/x.jpg'
	});
	await db.insert(s.people).values({ id: 'P901', name: 'Ana', searchText: 'ana' });
	await db.insert(s.credits).values({ filmId: 'Q901', personId: 'P901', role: 'cast', billing: 0 });
	await db
		.insert(s.filmTmdb)
		.values({ filmId: 'Q902', tmdbId: 902, extras: { collectionId: 77 } as never });
	const r = await checkImported(db, [
		{ kind: 'film', tmdbId: 901 },
		{ kind: 'film', tmdbId: 902 },
		{ kind: 'show', tmdbId: 901 }
	]);
	expect(r).toEqual({
		approved: 3,
		held: 2,
		missing: ['show 901'],
		notOnShelves: ['film 902 Q902'],
		noPoster: ['film 902 Q902'],
		noCast: ['film 902 Q902'],
		noEmbedding: ['film 901 Q901', 'film 902 Q902'],
		noCollection: ['film 902 Q902'],
		possibleDuplicate: ['film 902 Q902']
	});
});
