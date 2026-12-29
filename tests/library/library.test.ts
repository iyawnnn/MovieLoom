import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import {
	deleteAccount,
	MAX_WATCH_EVENTS,
	exportUser,
	getLibrary,
	libraryStates,
	markWatched,
	setFavorite,
	setRating,
	setWatching,
	setWatchlist,
	undoWatched,
	unwatchFilm
} from '../../src/lib/server/library';
import * as s from '../../src/lib/server/db/schema';
import type { Db } from '../../src/lib/server/db/types';
import { testDb } from '../helpers/db';
import { addImage } from '../catalog/seed';

let db: Db;

beforeEach(async () => {
	({ db } = await testDb());
	for (const id of ['A', 'B']) {
		await db.insert(s.user).values({ id, name: id, email: `${id}@x.test` });
	}
	await db.insert(s.films).values([
		{ id: 'Q1', titleOriginal: 'One', year: 2000 },
		{ id: 'Q2', titleOriginal: 'Two', year: 2001 }
	]);
});

const rows = (u: string) => db.select().from(s.library).where(eq(s.library.userId, u));

describe('library states', () => {
	it('gives the flags of every title one account has touched, and nobody else their own', async () => {
		await setFavorite(db, 'A', 'Q1', true);
		await setRating(db, 'A', 'Q1', 8);
		await markWatched(db, 'A', 'Q2');
		await markWatched(db, 'A', 'Q2');
		const none = { watchlist: false, watching: false, favorite: false, rating: null };
		expect(await libraryStates(db, 'A')).toEqual({
			Q1: { ...none, favorite: true, rating: 8, watched: false },
			Q2: { ...none, watched: true }
		});
		expect(await libraryStates(db, 'B')).toEqual({});
	});
});

describe('library flags', () => {
	it('keeps one row when the same toggle arrives many times at once', async () => {
		await Promise.all(
			Array.from({ length: 12 }, (_, i) =>
				i % 2 ? setWatchlist(db, 'A', 'Q1', true) : setFavorite(db, 'A', 'Q1', true)
			)
		);
		const mine = await rows('A');
		expect(mine).toHaveLength(1);
		expect(mine[0]).toMatchObject({ watchlist: true, favorite: true });
		expect(await rows('B')).toHaveLength(0);
	});

	it('upserts idempotently and keeps other columns', async () => {
		await setWatchlist(db, 'A', 'Q1', true);
		await setWatchlist(db, 'A', 'Q1', true);
		await setFavorite(db, 'A', 'Q1', true);
		await setRating(db, 'A', 'Q1', 7);
		await setWatchlist(db, 'A', 'Q1', false);
		const r = await rows('A');
		expect(r).toHaveLength(1);
		expect(r[0]).toMatchObject({ watchlist: false, favorite: true, rating: 7 });
	});

	it('rejects ratings outside 1..10 integers and clears on null', async () => {
		for (const bad of [0, 11, 1.5, NaN]) {
			await expect(setRating(db, 'A', 'Q1', bad)).rejects.toThrow('invalid rating');
		}
		await setRating(db, 'A', 'Q1', 10);
		await setRating(db, 'A', 'Q1', null);
		expect((await rows('A'))[0].rating).toBeNull();
	});

	it('refuses tier C films and hides ones that became tier C', async () => {
		await db.insert(s.films).values({ id: 'Q9', titleOriginal: 'Nine', tier: 'C' });
		await expect(setWatchlist(db, 'A', 'Q9', true)).rejects.toThrow('unknown film');
		await setWatchlist(db, 'A', 'Q1', true);
		await db.update(s.films).set({ tier: 'C' }).where(eq(s.films.id, 'Q1'));
		expect((await getLibrary(db, 'A')).watchlist).toHaveLength(0);
	});

	it('rejects unknown films', async () => {
		await expect(setWatchlist(db, 'A', 'nope', true)).rejects.toThrow('unknown film');
		await expect(setFavorite(db, 'A', 'nope', true)).rejects.toThrow('unknown film');
		await expect(setRating(db, 'A', 'nope', 5)).rejects.toThrow('unknown film');
		await expect(markWatched(db, 'A', 'nope')).rejects.toThrow('unknown film');
	});
});

describe('watched', () => {
	it('clears the watchlist and keeps a second event on rewatch', async () => {
		await setWatchlist(db, 'A', 'Q1', true);
		const { eventId } = await markWatched(db, 'A', 'Q1', '2026-01-01');
		expect((await rows('A'))[0].watchlist).toBe(false);
		const second = await markWatched(db, 'A', 'Q1');
		expect(second.eventId).not.toBe(eventId);
		const ev = await db.select().from(s.watchEvents).where(eq(s.watchEvents.userId, 'A'));
		expect(ev).toHaveLength(2);
		const lib = await getLibrary(db, 'A');
		expect(lib.watched).toHaveLength(1);
		expect(lib.watched[0]).toMatchObject({ id: 'Q1', count: 2 });
	});

	it('undo deletes the event and optionally restores the watchlist', async () => {
		await setWatchlist(db, 'A', 'Q1', true);
		const { eventId } = await markWatched(db, 'A', 'Q1');
		expect(await undoWatched(db, 'A', eventId, { restoreWatchlist: true })).toBe(true);
		expect((await rows('A'))[0].watchlist).toBe(true);
		expect(await db.select().from(s.watchEvents)).toHaveLength(0);
		expect(await undoWatched(db, 'A', eventId)).toBe(false);
	});

	it('undo without the option leaves the watchlist off', async () => {
		const { eventId } = await markWatched(db, 'A', 'Q1');
		expect(await undoWatched(db, 'A', eventId)).toBe(true);
		expect((await rows('A'))[0].watchlist).toBe(false);
	});
});

describe('a show in progress', () => {
	beforeEach(async () => {
		await db.insert(s.films).values({ id: 'TV1', titleOriginal: 'Show', year: 2010, kind: 'show' });
	});
	const lists = async () => {
		const lib = await getLibrary(db, 'A');
		return (['watchlist', 'watching', 'watched', 'favorites', 'rated'] as const).filter((k) =>
			lib[k].some((f) => f.id === 'TV1')
		);
	};

	it('moves between the watchlist, Watching and Watched, keeping favorite and rating', async () => {
		await setFavorite(db, 'A', 'TV1', true);
		await setRating(db, 'A', 'TV1', 9);
		const kept = ['favorites', 'rated'];
		await setWatchlist(db, 'A', 'TV1', true);
		expect(await lists()).toEqual(['watchlist', ...kept]);
		await setWatching(db, 'A', 'TV1', true);
		expect(await lists()).toEqual(['watching', ...kept]);
		await markWatched(db, 'A', 'TV1');
		expect(await lists()).toEqual(['watched', ...kept]);
		// Starting it again keeps the history; saving it for later stops it.
		await setWatching(db, 'A', 'TV1', true);
		expect(await lists()).toEqual(['watching', ...kept]);
		await setWatchlist(db, 'A', 'TV1', true);
		expect(await lists()).toEqual(['watchlist', 'watched', ...kept]);
		expect((await rows('A'))[0]).toMatchObject({ favorite: true, rating: 9 });
	});

	it('Undo puts a show back where it was', async () => {
		await setWatching(db, 'A', 'TV1', true);
		const { eventId } = await markWatched(db, 'A', 'TV1');
		await undoWatched(db, 'A', eventId, { restoreWatching: true });
		expect(await lists()).toEqual(['watching']);
	});

	it('is refused for a film, also through Undo', async () => {
		await expect(setWatching(db, 'A', 'Q1', true)).rejects.toThrow('not a show');
		const { eventId } = await markWatched(db, 'A', 'Q1');
		await undoWatched(db, 'A', eventId, { restoreWatching: true });
		expect((await rows('A'))[0].watching).toBe(false);
	});

	it('is in the export', async () => {
		await setWatching(db, 'A', 'TV1', true);
		expect((await exportUser(db, 'A')).library[0]).toMatchObject({ filmId: 'TV1', watching: true });
	});
});

describe('authorization', () => {
	it('user A cannot undo or read user B data', async () => {
		await setWatchlist(db, 'B', 'Q1', true);
		await setRating(db, 'B', 'Q2', 9);
		const { eventId } = await markWatched(db, 'B', 'Q2');
		const before = await rows('B');

		expect(await undoWatched(db, 'A', eventId, { restoreWatchlist: true })).toBe(false);
		expect(await db.select().from(s.watchEvents).where(eq(s.watchEvents.id, eventId))).toHaveLength(
			1
		);
		expect(await rows('B')).toEqual(before);
		expect(await rows('A')).toHaveLength(0);

		const lib = await getLibrary(db, 'A');
		expect(lib).toEqual({ watchlist: [], watching: [], favorites: [], rated: [], watched: [] });
		const exp = await exportUser(db, 'A');
		expect(exp.library).toEqual([]);
		expect(exp.watchEvents).toEqual([]);
	});
});

describe('getLibrary and export', () => {
	it('returns film summaries per list', async () => {
		await setWatchlist(db, 'A', 'Q1', true);
		await setFavorite(db, 'A', 'Q2', true);
		await setRating(db, 'A', 'Q2', 8);
		const lib = await getLibrary(db, 'A');
		expect(lib.watchlist.map((f) => f.id)).toEqual(['Q1']);
		expect(lib.favorites.map((f) => f.id)).toEqual(['Q2']);
		expect(lib.rated[0]).toMatchObject({ id: 'Q2', myRating: 8, title: 'Two', year: 2001 });
		expect(lib.watchlist[0]).toHaveProperty('mature');
		expect(lib.watchlist[0]).toHaveProperty('tier');
	});

	it('exports only that user without session data', async () => {
		await setWatchlist(db, 'A', 'Q1', true);
		await setWatchlist(db, 'B', 'Q2', true);
		await markWatched(db, 'B', 'Q2');
		await db.insert(s.session).values({
			id: 's1',
			userId: 'A',
			token: 'SECRET-TOKEN',
			expiresAt: new Date(),
			updatedAt: new Date()
		});
		const exp = await exportUser(db, 'A');
		expect(exp.library).toHaveLength(1);
		expect(exp.watchEvents).toEqual([]);
		const json = JSON.stringify(exp);
		expect(json).not.toContain('SECRET-TOKEN');
		expect(json).not.toContain('B@x.test');
		expect(JSON.parse(json)).toEqual(exp);
	});
});

describe('watch log cap', () => {
	it('refuses new events past the cap, per user', async () => {
		await db
			.insert(s.watchEvents)
			.values(Array.from({ length: MAX_WATCH_EVENTS }, () => ({ userId: 'A', filmId: 'Q1' })));
		await expect(markWatched(db, 'A', 'Q2')).rejects.toThrow('watch log full');
		await expect(markWatched(db, 'B', 'Q2')).resolves.toHaveProperty('eventId');
	});
});

describe('deleteAccount usage rows', () => {
	it("removes every counter keyed by the user, per-minute variants included, and nobody else's", async () => {
		const mk = (scope: string) => ({ scope, day: '2026-12-25', aiTurns: 1 });
		await db
			.insert(s.usage)
			.values(
				[
					'user:A',
					'user:A@10:01',
					'lookup:user:A',
					'embed:user:A@10:02',
					'ask-user:A',
					'user:AB',
					'user:B'
				].map(mk)
			);
		await deleteAccount(db, 'A');
		const left = (await db.select().from(s.usage)).map((r) => r.scope).sort();
		expect(left).toEqual(['user:AB', 'user:B']);
	});
});

describe('deleteAccount', () => {
	it('removes the user and their rows but not others', async () => {
		for (const u of ['A', 'B']) {
			await setWatchlist(db, u, 'Q1', true);
			await markWatched(db, u, 'Q1');
			await db.insert(s.session).values({
				id: `s${u}`,
				userId: u,
				token: `t${u}`,
				expiresAt: new Date(),
				updatedAt: new Date()
			});
			await db
				.insert(s.account)
				.values({ id: `a${u}`, accountId: u, providerId: 'x', userId: u, updatedAt: new Date() });
			await db.insert(s.usage).values({ scope: `user:${u}`, day: '2026-12-24', aiTurns: 1 });
		}
		await db.insert(s.usage).values({ scope: 'ip:abc', day: '2026-12-24', aiTurns: 1 });

		await deleteAccount(db, 'A');

		const has = async (
			t: typeof s.library | typeof s.watchEvents | typeof s.session | typeof s.account,
			u: string
		) => (await db.select().from(t).where(eq(t.userId, u))).length;
		for (const t of [s.library, s.watchEvents, s.session, s.account]) {
			expect(await has(t, 'A')).toBe(0);
			expect(await has(t, 'B')).toBe(1);
		}
		expect(await db.select().from(s.user).where(eq(s.user.id, 'A'))).toHaveLength(0);
		expect(await db.select().from(s.user).where(eq(s.user.id, 'B'))).toHaveLength(1);
		const scopes = (await db.select().from(s.usage)).map((r) => r.scope).sort();
		expect(scopes).toEqual(['ip:abc', 'user:B']);
	});
});

describe('library artwork and unwatch', () => {
	it('carries the same-origin art path for films with a stored poster, null otherwise', async () => {
		await addImage(db, 'Q1', 'poster');
		for (const f of ['Q1', 'Q2']) {
			await markWatched(db, 'A', f);
			await setWatchlist(db, 'A', f, true);
			await setFavorite(db, 'A', f, true);
			await setRating(db, 'A', f, 7);
		}
		const lib = await getLibrary(db, 'A');
		for (const list of [lib.watchlist, lib.favorites, lib.rated, lib.watched]) {
			const byId = Object.fromEntries(list.map((r) => [r.id, r.posterUrl]));
			expect(byId.Q1).toMatch(/^\/art\//);
			expect(byId.Q1).not.toContain('example.test');
			expect(byId.Q2).toBeNull();
			expect(list.every((r) => !('poster' in r))).toBe(true);
		}
	});

	it('unwatchFilm removes all of one film events for that user only', async () => {
		await markWatched(db, 'A', 'Q1');
		await markWatched(db, 'A', 'Q1');
		await markWatched(db, 'A', 'Q2');
		await markWatched(db, 'B', 'Q1');
		expect(await unwatchFilm(db, 'A', 'Q1')).toBe(2);
		expect(await unwatchFilm(db, 'A', 'Q1')).toBe(0);
		expect((await getLibrary(db, 'A')).watched.map((r) => r.id)).toEqual(['Q2']);
		expect((await getLibrary(db, 'B')).watched).toHaveLength(1);
	});
});
