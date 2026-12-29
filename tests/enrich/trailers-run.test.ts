import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import * as s from '../../src/lib/server/db/schema';
import { trailersDue, validateTrailers } from '../../src/lib/server/enrich/trailers-run';
import { QuotaStop, YouTubeError } from '../../src/lib/server/enrich/youtube';
import type { Video } from '../../src/lib/server/ingest/trailers';
import { testDb } from '../helpers/db';

const { db, close } = await testDb();
afterAll(close);
const now = () => new Date('2026-12-24T00:00:00Z');

const V = (title: string, channelId: string, playable = true): Video => ({
	title,
	channelId,
	channelTitle: 'Chan',
	playable
});
const OFF = 'UCofficial';
function fakeYt(table: Record<string, Video | null>, searchHits: Record<string, string[]> = {}) {
	const calls = { videos: [] as string[][], search: [] as string[] };
	return {
		calls,
		yt: {
			videos: (ids: string[]) => {
				calls.videos.push(ids);
				return Promise.resolve(Object.fromEntries(ids.map((i) => [i, table[i] ?? null])));
			},
			search: (q: string) => {
				calls.search.push(q);
				const hit = Object.keys(searchHits).find((k) => q.includes(k));
				return Promise.resolve(hit ? searchHits[hit] : []);
			}
		}
	};
}
const vid = (n: number) => `video${String(n).padStart(6, '0')}`;
const seedFilm = (n: number, title = `Film ${n}`) =>
	db.insert(s.films).values({ id: `Q${n}`, titleOriginal: title, year: 2000, tier: 'A' });
const seedRow = (n: number, v: number, extra: Partial<typeof s.trailers.$inferInsert> = {}) =>
	db.insert(s.trailers).values({ filmId: `Q${n}`, videoId: vid(v), origin: 'trakt', ...extra });
const rows = () => db.select().from(s.trailers);

beforeEach(async () => {
	for (const t of [s.trailers, s.channels, s.films, s.people] as const) await db.delete(t);
	await db.insert(s.channels).values({ channelId: OFF, name: 'Studio', class: 'official' });
});

describe('validateTrailers', () => {
	it('marks a playable trailer from an allowlisted channel official and stamps validation', async () => {
		await seedFilm(1);
		await seedRow(1, 1);
		const { yt } = fakeYt({ [vid(1)]: V('Film 1 Official Trailer', OFF) });
		const st = await validateTrailers(db, yt, { ids: ['Q1'], now });
		expect(await rows()).toMatchObject([
			{ status: 'official', channelId: OFF, validatedAt: now() }
		]);
		expect(st).toMatchObject({ official: 1, stoppedBy: null });
	});

	it('keeps a playable trailer from an unknown channel as unverified (not shown)', async () => {
		await seedFilm(1);
		await seedRow(1, 1);
		const { yt } = fakeYt({ [vid(1)]: V('Film 1 Trailer', 'UCother') });
		await validateTrailers(db, yt, { ids: ['Q1'], now, maxSearches: 0 });
		expect((await rows())[0].status).toBe('unverified');
	});

	it('removes a trailer that is deleted, private or not embeddable', async () => {
		await seedFilm(1);
		await seedFilm(2);
		await seedRow(1, 1);
		await seedRow(2, 2);
		const { yt } = fakeYt({ [vid(1)]: null, [vid(2)]: V('Film 2 Trailer', OFF, false) });
		const st = await validateTrailers(db, yt, { ids: ['Q1', 'Q2'], now, maxSearches: 0 });
		expect(await rows()).toHaveLength(0);
		expect(st.removed).toBe(2);
	});

	it('skips a film validated recently, so a rerun spends nothing', async () => {
		await seedFilm(1);
		await seedRow(1, 1, {
			status: 'official',
			channelId: OFF,
			validatedAt: new Date('2026-12-20T00:00:00Z')
		});
		const f = fakeYt({});
		await validateTrailers(db, f.yt, { ids: ['Q1'], now });
		expect(f.calls.videos).toHaveLength(0);
		expect(f.calls.search).toHaveLength(0);
	});

	it('revalidates a trailer older than the freshness window', async () => {
		await seedFilm(1);
		await seedRow(1, 1, {
			status: 'official',
			channelId: OFF,
			validatedAt: new Date('2026-11-01T00:00:00Z')
		});
		const f = fakeYt({ [vid(1)]: V('Film 1 Official Trailer', OFF) });
		await validateTrailers(db, f.yt, { ids: ['Q1'], now });
		expect(f.calls.videos).toHaveLength(1);
		expect((await rows())[0].validatedAt).toEqual(now());
	});

	it('revalidates early when asked to, so trailers do not all lapse at once', async () => {
		await seedFilm(1);
		await seedRow(1, 1, {
			status: 'official',
			channelId: OFF,
			validatedAt: new Date('2026-12-20T00:00:00Z')
		});
		const early = { kind: 'film' as const, searches: 0, now: now() };
		expect(await trailersDue(db, early)).toEqual([]);
		expect(await trailersDue(db, { ...early, freshDays: 3 })).toEqual(['Q1']);
		const f = fakeYt({ [vid(1)]: V('Film 1 Official Trailer', OFF) });
		await validateTrailers(db, f.yt, { ids: ['Q1'], now, maxSearches: 0, freshDays: 3 });
		expect((await rows())[0].validatedAt).toEqual(now());
	});

	it('searches only for films still lacking an official trailer, and stores an official hit', async () => {
		await seedFilm(1, 'Himala');
		const f = fakeYt({ [vid(9)]: V('Himala | Official Trailer', OFF) }, { Himala: [vid(9)] });
		const st = await validateTrailers(db, f.yt, { ids: ['Q1'], now });
		expect(f.calls.search).toEqual(['Himala 2000 trailer']);
		expect(await rows()).toMatchObject([{ videoId: vid(9), origin: 'search', status: 'official' }]);
		expect(st.searched).toBe(1);
		const [film] = await db.select().from(s.films).where(eq(s.films.id, 'Q1'));
		expect(film.src).toMatchObject({ trailerSearch: { source: 'youtube' } });
	});

	it('ignores a search hit that is another film on an allowlisted channel', async () => {
		await seedFilm(1, 'Himala');
		const f = fakeYt(
			{ [vid(9)]: V('Himala Returns | Official Trailer', OFF) },
			{ Himala: [vid(9)] }
		);
		await validateTrailers(db, f.yt, { ids: ['Q1'], now });
		expect(await rows()).toHaveLength(0);
	});

	it('does not search the same film again within 30 days', async () => {
		await seedFilm(1);
		const f = fakeYt({});
		await validateTrailers(db, f.yt, { ids: ['Q1'], now });
		await validateTrailers(db, f.yt, { ids: ['Q1'], now });
		expect(f.calls.search).toHaveLength(1);
	});

	it('honours the search cap', async () => {
		await seedFilm(1);
		await seedFilm(2);
		const f = fakeYt({});
		const st = await validateTrailers(db, f.yt, { ids: ['Q1', 'Q2'], now, maxSearches: 1 });
		expect(f.calls.search).toHaveLength(1);
		expect(st.searched).toBe(1);
	});

	it('stops searching when the search quota is gone but still validates the remaining films', async () => {
		await seedFilm(1);
		await seedFilm(2);
		await seedRow(2, 2);
		const yt = {
			videos: (ids: string[]) =>
				Promise.resolve(Object.fromEntries(ids.map((i) => [i, V('Film 2 Official Trailer', OFF)]))),
			search: () => Promise.reject(new QuotaStop('search budget', 'search'))
		};
		const st = await validateTrailers(db, yt, { ids: ['Q1', 'Q2'], now, chunk: 1 });
		expect(st).toMatchObject({ searchStopped: true, stoppedBy: null, official: 1 });
		expect((await rows())[0]).toMatchObject({ filmId: 'Q2', status: 'official' });
	});

	it('stops cleanly when the validation quota is gone, keeping what was already written', async () => {
		await seedFilm(1);
		await seedFilm(2);
		await seedRow(1, 1);
		await seedRow(2, 2);
		let n = 0;
		const yt = {
			videos: (ids: string[]) =>
				n++ === 0
					? Promise.resolve(
							Object.fromEntries(ids.map((i) => [i, V('Film 1 Official Trailer', OFF)]))
						)
					: Promise.reject(new QuotaStop('units')),
			search: () => Promise.resolve([])
		};
		const st = await validateTrailers(db, yt, { ids: ['Q1', 'Q2'], now, chunk: 1, maxSearches: 0 });
		expect(st.stoppedBy).toBe('quota');
		expect((await rows()).map((r) => [r.filmId, r.status]).sort()).toEqual([
			['Q1', 'official'],
			['Q2', 'unverified']
		]);
	});

	it('counts a provider error and keeps the old rows', async () => {
		await seedFilm(1);
		await seedRow(1, 1);
		const yt = {
			videos: () => Promise.reject(new YouTubeError('videos: HTTP 503')),
			search: () => Promise.resolve([])
		};
		const st = await validateTrailers(db, yt, { ids: ['Q1'], now, maxSearches: 0 });
		expect(st.errors).toBe(1);
		expect(await rows()).toHaveLength(1);
	});

	it('accepts a filmmaker-owned channel named after the director', async () => {
		await seedFilm(1, 'Alpha');
		await seedRow(1, 1);
		await db.insert(s.people).values({ id: 'P1', name: 'Jane Dir' });
		await db.insert(s.credits).values({ filmId: 'Q1', personId: 'P1', role: 'director' });
		const { yt } = fakeYt({
			[vid(1)]: { ...V('Alpha Trailer', 'UCjane'), channelTitle: 'Jane Dir' }
		});
		await validateTrailers(db, yt, { ids: ['Q1'], now, maxSearches: 0 });
		expect((await rows())[0].status).toBe('filmmaker');
	});
	it('does not trust a channel named after the director when the video is not a trailer for the film', async () => {
		await seedFilm(1, 'Alpha');
		await seedRow(1, 1);
		await db.insert(s.people).values({ id: 'P1', name: 'Jane Dir' });
		await db.insert(s.credits).values({ filmId: 'Q1', personId: 'P1', role: 'director' });
		const { yt } = fakeYt({
			[vid(1)]: { ...V('Totally unrelated upload', 'UCjane'), channelTitle: 'Jane Dir' }
		});
		await validateTrailers(db, yt, { ids: ['Q1'], now, maxSearches: 0 });
		expect((await rows())[0].status).toBe('unverified');
	});
});

it('picks only what is due: old checks, new trailers, and as many searches as are left', async () => {
	const days = (n: number) => new Date(now().getTime() - n * 86_400_000);
	for (const n of [1, 2, 3, 4, 5, 6, 7]) {
		await seedFilm(n);
		await db.insert(s.filmTmdb).values({ filmId: `Q${n}`, tmdbId: n, popularity: n });
	}
	const searched = { trailerSearch: { at: days(3).toISOString() } };
	await seedRow(1, 1, { status: 'official', validatedAt: days(3) }); // fine for now
	await seedRow(2, 2, { status: 'official', validatedAt: days(26) }); // due again
	await seedRow(3, 3); // never checked
	await seedRow(4, 4, { validatedAt: days(3) }); // checked, not usable, looked up lately
	for (const id of ['Q2', 'Q3', 'Q4'])
		await db.update(s.films).set({ src: searched }).where(eq(s.films.id, id));
	await db.update(s.films).set({ tier: 'B' }).where(eq(s.films.id, 'Q7'));
	const due = (searches: number) => trailersDue(db, { kind: 'film', searches, now: now() });
	expect(await due(0)).toEqual(['Q3', 'Q2']);
	expect(await due(1)).toEqual(['Q6', 'Q3', 'Q2']);
	expect(await due(30)).toEqual(['Q6', 'Q5', 'Q3', 'Q2']);
});
