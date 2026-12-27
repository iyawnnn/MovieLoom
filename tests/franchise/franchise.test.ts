import { readdirSync, readFileSync } from 'node:fs';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
	arrange,
	nextUnwatched,
	plainNote,
	progress,
	seasonsLabel,
	sectionsOf,
	sourceLabel,
	storyContinuities,
	viewsOf,
	type TimelineEntry
} from '../../src/lib/franchise';
import {
	resetFranchiseCache,
	franchisePicks,
	namedFranchise
} from '../../src/lib/server/franchise/companion';
import { loadFranchise, loadLinks, validateFranchise } from '../../src/lib/server/franchise/import';
import {
	findFranchises,
	getFranchise,
	listFranchises
} from '../../src/lib/server/franchise/queries';
import { franchiseEntries, user, watchEvents } from '../../src/lib/server/db/schema';
import { retrieveCandidates } from '../../src/lib/server/ai/retrieve';
import { testDb } from '../helpers/db';
import { addFilm, addImage } from '../catalog/seed';

const { db, close } = await testDb();
afterAll(close);

const SRC = {
	id: 's1',
	url: 'https://example.test/list',
	publisher: 'Example',
	title: 'List',
	accessed: '2026-12-25'
};
const entry = (o: Record<string, unknown>) => ({
	title: 'X',
	year: 2000,
	type: 'film',
	qid: null,
	releaseDate: null,
	group: null,
	continuity: 'main',
	releaseOrder: null,
	storyOrder: null,
	releaseSource: 's1',
	storySource: null,
	confidence: 'reviewed',
	note: null,
	verifiedOn: '2026-12-25',
	...o
});
const file = (
	slug: string,
	name: string,
	entries: unknown[],
	extra: Record<string, unknown> = {}
) => ({
	slug,
	name,
	kind: 'franchise',
	wikidata: null,
	description: `${name} test data.`,
	sources: [SRC],
	groups: [{ key: 'p1', name: 'Part One', kind: 'phase', parent: null, source: 's1' }],
	continuities: [
		{ key: 'main', name: 'Main line', explanation: 'The main one.', source: 's1', canon: true }
	],
	entries,
	links: [],
	...extra
});

describe('validateFranchise', () => {
	it('drops a story order that has no source, and marks the entry uncertain', () => {
		const { file: f, problems } = validateFranchise(
			file('t', 'T', [entry({ title: 'A', storyOrder: 1, storySource: null })])
		);
		expect(f!.entries[0]).toMatchObject({ storyOrder: null, confidence: 'uncertain' });
		expect(problems.join()).toMatch(/without a source/);
	});
	it('rejects a story order that cites an unknown source, and repeated positions', () => {
		const { file: f, problems } = validateFranchise(
			file('t', 'T', [
				entry({ title: 'A', storyOrder: 1, storySource: 'nope' }),
				entry({ title: 'B', storyOrder: 2, storySource: 's1' }),
				entry({ title: 'C', storyOrder: 2, storySource: 's1' })
			])
		);
		expect(f!.entries.map((e) => e.storyOrder)).toEqual([null, 2, null]);
		expect(problems.join()).toMatch(/unknown source nope/);
		expect(problems.join()).toMatch(/repeats story order 2/);
	});
	it('refuses a malformed file, unknown types and non-https sources', () => {
		expect(validateFranchise('x').file).toBeNull();
		expect(
			validateFranchise({ slug: 'Bad Slug', name: 'n', kind: 'k', description: 'd' }).file
		).toBeNull();
		const r = validateFranchise({
			...file('t', 'T', [entry({ type: 'podcast' })]),
			sources: [{ ...SRC, url: 'http://insecure.test' }]
		});
		expect(r.file!.entries).toHaveLength(0);
		expect(r.file!.sources).toHaveLength(0);
	});
});

const e = (position: number, o: Partial<TimelineEntry>): TimelineEntry => ({
	position,
	title: `E${position}`,
	year: 2000 + position,
	type: 'film',
	releaseDate: null,
	group: null,
	continuity: 'main',
	releaseOrder: null,
	storyOrder: null,
	releaseSource: null,
	storySource: null,
	confidence: 'reviewed',
	note: null,
	seasons: null,
	verifiedOn: null,
	film: null,
	watched: null,
	...o
});

describe('television in a timeline', () => {
	const film = (id: string) => ({ id, title: id }) as NonNullable<TimelineEntry['film']>;
	const mixed = [
		e(0, { film: film('Q1'), watched: true }),
		e(1, { type: 'tv', film: film('Q2'), watched: true, seasons: [1] }),
		e(2, { film: film('Q3'), watched: false }),
		e(3, { type: 'tv', film: film('Q2'), watched: true, seasons: [2, 3] }),
		e(4, { type: 'short' })
	];
	it('counts a show once, however many places its seasons have', () => {
		const all = arrange(mixed, { order: 'release', show: 'titles' }).items;
		expect(all).toHaveLength(4);
		expect(progress(all)).toEqual({ watched: 2, total: 3 });
	});
	it('offers only the views that differ, and skips films where there is one at most', () => {
		expect(viewsOf(mixed)).toEqual(['movies', 'titles', 'all']);
		expect(viewsOf(mixed.filter((x) => x.type === 'film'))).toEqual(['movies']);
		expect(viewsOf(mixed.filter((x) => x.position === 0 || x.type === 'tv'))).toEqual(['titles']);
		expect(viewsOf(mixed.filter((x) => x.type === 'tv'))).toEqual(['titles']);
	});
	it('names seasons', () => {
		expect([null, [2], [2, 1], [1, 2, 3], [1, 3, 4]].map((s) => seasonsLabel(s))).toEqual([
			null,
			'Season 2',
			'Seasons 1 and 2',
			'Seasons 1 to 3',
			'Seasons 1, 3 and 4'
		]);
	});
});

describe('arrange', () => {
	const entries = [
		e(0, { releaseDate: '2003-05-01', storyOrder: 2 }),
		e(1, { releaseDate: '2001-01-01', storyOrder: 1 }),
		e(2, { releaseDate: '2002-01-01', type: 'tv' }),
		e(3, { releaseDate: '2004-01-01', continuity: 'other', storyOrder: 1 })
	];
	it('orders release by date and keeps series unless movies only', () => {
		expect(
			arrange(entries, { order: 'release', show: 'all' }).items.map((x) => x.position)
		).toEqual([1, 2, 0, 3]);
		expect(
			arrange(entries, { order: 'release', show: 'movies' }).items.map((x) => x.position)
		).toEqual([1, 0, 3]);
	});
	it('story order lists only sourced positions in one continuity; the rest are unplaced and unnumbered', () => {
		const a = arrange(entries, { order: 'story', show: 'all', continuity: 'main' });
		expect(a.items.map((x) => x.position)).toEqual([1, 0]);
		expect(a.unplaced.map((x) => x.position)).toEqual([2]);
	});
	it('finds the next unwatched catalog film and counts progress', () => {
		const film = (id: string) => ({ id }) as TimelineEntry['film'];
		const items = [
			e(0, { film: film('a'), watched: true }),
			e(1, { film: film('b'), watched: false }),
			e(2, { film: film('c'), watched: false }),
			e(3, { watched: null })
		];
		expect(nextUnwatched(items)?.position).toBe(1);
		expect(progress(items)).toEqual({ watched: 1, total: 3 });
		expect(progress([e(0, {})])).toBeNull();
	});
	it('never counts or suggests a film that is not out, though it is a movie', () => {
		const film = { id: 'x' } as TimelineEntry['film'];
		const items = [
			e(0, { film, watched: false, releaseDate: '2999-01-01' }),
			e(1, { film, watched: false, type: 'upcoming' }),
			e(2, { film, watched: false, year: 2999 }),
			e(3, { film, watched: false })
		];
		expect(nextUnwatched(items)?.position).toBe(3);
		expect(progress(items)).toEqual({ watched: 0, total: 1 });
		expect(arrange(items, { order: 'release', show: 'movies' }).items).toHaveLength(4);
	});
	it('offers story order only where it differs from release order', () => {
		expect(storyContinuities(entries)).toEqual([]);
		expect(
			storyContinuities([...entries, e(4, { releaseDate: '2009-01-01', storyOrder: 0 })])
		).toEqual(['main']);
	});
});

describe('what the sources panel says', () => {
	it('turns every stored source title and note into plain words', () => {
		const dir = 'data/franchise';
		for (const name of readdirSync(dir).filter((n) => n.endsWith('.json'))) {
			const d = JSON.parse(readFileSync(`${dir}/${name}`, 'utf8')) as {
				orderNote?: string;
				sources?: { id: string; title: string }[];
				entries?: { note?: string | null }[];
			};
			const text = [
				...(d.sources ?? []).map((s) => sourceLabel(s.title)),
				...(d.entries ?? []).flatMap((x) => (x.note ? [plainNote(x.note)] : [])),
				...(d.orderNote ? [plainNote(d.orderNote, d.sources)] : [])
			];
			for (const s of text) {
				expect(s.trim()).not.toBe('');
				expect(s).not.toMatch(/QID|\bQ\d+|wbgetentities|\.json|[a-z]Order\b|\bs\d\b/);
			}
		}
	});
});

describe('sectionsOf', () => {
	const named = (...keys: string[]) => keys.map((key) => ({ key, name: key.toUpperCase() }));
	const run = (groups: (string | null)[]) => groups.map((group, i) => e(i, { group }));
	it('lists each part once, and knows phases in a row from parts that overlap', () => {
		const f = { groups: named('b', 'a', 'unused'), continuities: named('main') };
		const row = sectionsOf(f, run(['a', 'a', 'a', 'b', 'b', 'b', 'b']))!;
		expect(row).toMatchObject({ by: 'group', inSequence: true });
		expect(row.list.map((s) => [s.key, s.items.length])).toEqual([
			['a', 3],
			['b', 4]
		]);
		const mixed = sectionsOf(f, run(['a', 'b', 'a', 'b', null, 'b', 'b']))!;
		expect(mixed.inSequence).toBe(false);
		expect(mixed.list.map((s) => s.key)).toEqual(['a', 'b', 'other']);
		expect(sectionsOf(f, run(['a', 'b']))).toBeNull(); // too short to divide
	});
	it('keeps three or more continuities apart rather than using the groups', () => {
		const items = ['x', 'y', 'z', 'x', 'y', 'z', 'x'].map((continuity, i) =>
			e(i, { continuity, group: 'a' })
		);
		const s = sectionsOf({ groups: named('a'), continuities: named('x', 'y', 'z') }, items)!;
		expect(s.by).toBe('continuity');
		expect(s.list.map((p) => p.items.length)).toEqual([3, 2, 2]);
	});
});

describe('loaded franchise data', () => {
	beforeEach(() => resetFranchiseCache());
	it('loads, matches catalog films by id then by title and year, and reports the unmatched', async () => {
		for (const [id, t, y, extra] of [
			['Q1', 'Alpha One', 2001, {}],
			['Q2', 'Alpha Two', 2003, { mature: true }],
			['Q3', 'Alpha Three', 2005, { tier: 'C' }]
		] as const)
			await addFilm(db, id, { titleOriginal: t, year: y, ...extra });
		const { file: f } = validateFranchise(
			file('alpha', 'Alpha Saga', [
				entry({
					title: 'Alpha One',
					year: 2001,
					qid: 'Q1',
					releaseDate: '2001-03-01',
					group: 'p1',
					storyOrder: 2,
					storySource: 's1'
				}),
				entry({
					title: 'Alpha Two',
					year: 2003,
					releaseDate: '2003-03-01',
					storyOrder: 1,
					storySource: 's1'
				}),
				entry({ title: 'Alpha Three', year: 2005, qid: 'Q3', releaseDate: '2005-03-01' }),
				entry({ title: 'Alpha Four', year: 2008, qid: 'Q999', releaseDate: '2008-03-01' }),
				entry({ title: 'Alpha Show', year: 2004, type: 'tv', releaseDate: '2004-03-01' })
			])
		);
		const report = await loadFranchise(db, f!);
		expect(report).toMatchObject({ entries: 5, matchedFilms: 3 });
		expect(report.unmatchedFilms).toEqual(['Alpha Four (2008)']);
		// Loading again replaces rather than duplicates.
		await loadFranchise(db, f!);
		expect(await db.select().from(franchiseEntries)).toHaveLength(5);
		const cards = await listFranchises(db);
		expect(cards).toMatchObject([{ slug: 'alpha', films: 4, entries: 5 }]);
	});

	it('gives each collection banner and poster art from its own films, never tier C, and finds collections by name', async () => {
		await addImage(db, 'Q1', 'poster');
		await addImage(db, 'Q1', 'backdrop');
		await addImage(db, 'Q3', 'poster'); // tier C: must never surface
		await addImage(db, 'Q2', 'poster'); // Mature: the shared index never shows its art
		await addImage(db, 'Q2', 'backdrop');
		const [card] = await listFranchises(db);
		expect(card.backdropUrl).toBe('/art/Q1/backdrop');
		expect(card.posters.map((p) => p.title)).toEqual(['Alpha One']);
		expect(card.posters[0].posterUrl).toBe('/art/Q1/poster');
		expect((await findFranchises(db, 'saga alpha')).map((h) => h.slug)).toEqual(['alpha']);
		expect(await findFranchises(db, 'zzz')).toEqual([]);
		expect(await findFranchises(db, '%%')).toEqual([]); // a wildcard is text, not a pattern
		expect(await findFranchises(db, 'a')).toEqual([]);
	});

	it('lists a Mature film with its artwork and its Mature flag', async () => {
		const film = (await getFranchise(db, 'alpha', {}))!.entries.find(
			(x) => x.title === 'Alpha Two'
		)!.film!;
		expect(film).toMatchObject({ mature: true, posterUrl: '/art/Q2/poster' });
	});

	it('lists Mature films by name, never tier C, and marks watched only for the signed-in viewer', async () => {
		await db.insert(user).values({ id: 'u1', name: 'U', email: 'u1@example.invalid' });
		await db.insert(watchEvents).values({ userId: 'u1', filmId: 'Q1' });
		const anon = await getFranchise(db, 'alpha', {});
		expect(anon!.entries.map((x) => x.title)).toEqual([
			'Alpha One',
			'Alpha Two',
			'Alpha Four',
			'Alpha Show'
		]);
		expect(anon!.entries.every((x) => x.watched === null)).toBe(true);
		expect(anon!.entries.find((x) => x.title === 'Alpha Two')!.film!.mature).toBe(true);
		const mine = await getFranchise(db, 'alpha', {}, 'u1');
		expect(mine!.entries.find((x) => x.title === 'Alpha One')!.watched).toBe(true);
		expect(mine!.entries.find((x) => x.title === 'Alpha Two')!.watched).toBe(false);
		const other = await getFranchise(db, 'alpha', {}, 'nobody');
		expect(other!.entries.find((x) => x.title === 'Alpha One')!.watched).toBe(false);
	});

	it('names a franchise from words, initials or a capitalised first word, but not from a description', async () => {
		expect((await namedFranchise(db, 'Alpha Saga films in order'))?.slug).toBe('alpha');
		expect(
			(await namedFranchise(db, 'what Alpha movie next?', 'what Alpha movie next'))?.slug
		).toBe('alpha');
		expect(await namedFranchise(db, 'scary movies')).toBeNull();
	});

	it('answers in release order, in sourced story order, and says so when there is none', async () => {
		const rel = await franchisePicks(db, 'alpha', 'Alpha movies', {}, {});
		expect(rel!.films.map((x) => x.film.id)).toEqual(['Q1', 'Q2']);
		expect(rel!.films[0].reason).toBe('#1 in release order');
		const story = await franchisePicks(db, 'alpha', 'Alpha movies in chronological order', {}, {});
		expect(story!.films.map((x) => x.film.id)).toEqual(['Q2', 'Q1']);
		expect(story!.films[0].reason).toMatch(/Story position 1 in story order/);
		const { file: g } = validateFranchise(
			file('beta', 'Beta World', [entry({ title: 'Beta One', year: 2010, qid: 'Q1' })])
		);
		await loadFranchise(db, g!);
		const none = await franchisePicks(db, 'beta', 'Beta World chronological', {}, {});
		expect(none!.order).toBe('release');
		expect(none!.notes).toEqual([{ kind: 'franchise_no_story' }]);
	});

	it('picks what to watch next from the viewer log, and is honest without one', async () => {
		const anon = await franchisePicks(db, 'alpha', 'what Alpha movie should I watch next', {}, {});
		expect(anon!.notes).toEqual([{ kind: 'franchise_signin' }]);
		expect(anon!.films[0].film.id).toBe('Q1');
		const me = await franchisePicks(
			db,
			'alpha',
			'what Alpha movie should I watch next',
			{},
			{ userId: 'u1' }
		);
		expect(me!.films.map((x) => x.film.id)).toEqual(['Q2']);
		expect(me!.films[0].reason).toMatch(/Next unwatched.*watched 1 of 2/);
		await db.insert(watchEvents).values({ userId: 'u1', filmId: 'Q2' });
		const done = await franchisePicks(
			db,
			'alpha',
			'what Alpha movie should I watch next',
			{},
			{ userId: 'u1' }
		);
		expect(done!.notes).toEqual([{ kind: 'franchise_done' }]);
		expect(done!.films).toHaveLength(2);
	});

	it('"more" reads a franchise longer than one list to its end, then stops', async () => {
		const ids = Array.from({ length: 15 }, (_, i) => `Q9${String(i).padStart(2, '0')}`);
		for (const [i, id] of ids.entries())
			await addFilm(db, id, { titleOriginal: `Gamma Ray ${i}`, year: 1990 + i });
		const { file: g } = validateFranchise(
			file(
				'gamma',
				'Gamma Ray',
				ids.map((qid, i) => entry({ title: `Gamma Ray ${i}`, year: 1990 + i, qid }))
			)
		);
		await loadFranchise(db, g!);
		resetFranchiseCache();
		const next = async (shown: string[]) =>
			(await retrieveCandidates(db, 'Gamma Ray movies, more', { shown })).candidates.map(
				(c) => c.id
			);
		expect(await next(ids.slice(0, 6))).toEqual(ids.slice(6));
		expect(await next(ids.slice(0, 12))).toEqual(ids.slice(12));
		// Never films from outside it.
		expect(await next(ids)).toEqual([]);
	});

	it('feeds the companion: franchise answer first, with the viewer id only used to read their own log', async () => {
		const r = await retrieveCandidates(db, 'Alpha Saga movies in order', {});
		expect(r.match).toEqual({ kind: 'franchise', name: 'Alpha Saga' });
		expect(r.candidates.map((c) => c.id)).toEqual(['Q1', 'Q2']);
		expect(r.reasons.get('Q1')).toBe('#1 in release order');
	});

	it('links a parent to a child franchise and shows both directions', async () => {
		await loadLinks(db, 'alpha', [
			{ child: 'beta', note: 'Beta is part of Alpha.' },
			{ child: 'missing', note: null }
		]);
		expect((await getFranchise(db, 'alpha', {}))!.related).toEqual([
			{ slug: 'beta', name: 'Beta World', note: 'Beta is part of Alpha.', direction: 'part' }
		]);
		expect((await getFranchise(db, 'beta', {}))!.related[0]).toMatchObject({
			slug: 'alpha',
			direction: 'parent'
		});
		expect(await getFranchise(db, 'nope', {})).toBeNull();
	});
});
