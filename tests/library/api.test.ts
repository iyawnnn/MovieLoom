import { afterAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { films, user, userSignal } from '../../src/lib/server/db/schema';
import { BadRequest, parseLibraryAction, runLibraryAction } from '../../src/lib/server/library/api';
import { getLibrary } from '../../src/lib/server/library';
import { testDb } from '../helpers/db';

describe('parseLibraryAction', () => {
	it('accepts every action in its exact shape', () => {
		expect(parseLibraryAction({ action: 'watchlist', filmId: 'Q1', on: true })).toEqual({
			action: 'watchlist',
			filmId: 'Q1',
			on: true
		});
		expect(
			parseLibraryAction({ action: 'rating', filmId: 'ml:some-film', rating: null })
		).toMatchObject({ rating: null });
		// A film only TMDB lists has a T id and belongs in a library like any other.
		expect(parseLibraryAction({ action: 'watchlist', filmId: 'T12345', on: true })).toMatchObject({
			filmId: 'T12345'
		});
		expect(
			parseLibraryAction({ action: 'watched', filmId: 'Q1', watchedOn: '2026-01-02' })
		).toMatchObject({ watchedOn: '2026-01-02' });
		expect(parseLibraryAction({ action: 'unwatch', filmId: 'Q1', userId: 'b' })).toEqual({
			action: 'unwatch',
			filmId: 'Q1'
		});
		expect(parseLibraryAction({ action: 'undo-watched', eventId: 3 })).toEqual({
			action: 'undo-watched',
			eventId: 3,
			restoreWatchlist: false,
			restoreWatching: false
		});
		expect(parseLibraryAction({ action: 'watching', filmId: 'TV12345', on: true })).toEqual({
			action: 'watching',
			filmId: 'TV12345',
			on: true
		});
	});
	it.each([
		[null],
		['x'],
		[[]],
		[{ action: 'drop-table', filmId: 'Q1' }],
		[{ action: 'watchlist', filmId: 'Q1', on: 'yes' }],
		[{ action: 'watching', filmId: 'Q1' }],
		[{ action: 'watchlist', filmId: 'TV', on: true }],
		[{ action: 'watchlist', filmId: "Q1'; DROP", on: true }],
		[{ action: 'watchlist', filmId: 'q1', on: true }],
		[{ action: 'rating', filmId: 'Q1', rating: 0 }],
		[{ action: 'rating', filmId: 'Q1', rating: 11 }],
		[{ action: 'rating', filmId: 'Q1', rating: 5.5 }],
		[{ action: 'rating', filmId: 'Q1', rating: '5' }],
		[{ action: 'watched', filmId: 'Q1', watchedOn: '2026-13-45' }],
		[{ action: 'watched', filmId: 'Q1', watchedOn: 'yesterday' }],
		[{ action: 'undo-watched', eventId: -1 }],
		[{ action: 'undo-watched', eventId: '2' }],
		[{ action: 'unwatch' }],
		[{ action: 'unwatch', filmId: 'nope' }],
		[{ action: 'reaction', filmId: 'Q1', reaction: 'love' }],
		[{ action: 'reaction', filmId: 'Q1' }],
		[{ action: 'view', filmId: 'q1' }]
	])('rejects %j', (body) => {
		expect(() => parseLibraryAction(body)).toThrow(BadRequest);
	});
});

describe('runLibraryAction', async () => {
	const { db, close } = await testDb();
	afterAll(close);
	it('applies actions for the session user only and ignores any userId in the body', async () => {
		await db.insert(films).values({ id: 'Q1', titleOriginal: 'Film 1' });
		await db.insert(user).values([
			{ id: 'a', name: 'A', email: 'a@example.invalid' },
			{ id: 'b', name: 'B', email: 'b@example.invalid' }
		]);
		const evil = { action: 'watchlist', filmId: 'Q1', on: true, userId: 'b' };
		await runLibraryAction(db, 'a', parseLibraryAction(evil));
		expect((await getLibrary(db, 'a')).watchlist).toHaveLength(1);
		expect((await getLibrary(db, 'b')).watchlist).toHaveLength(0);
	});

	it('unwatch removes only the session user events for that film', async () => {
		await runLibraryAction(db, 'a', parseLibraryAction({ action: 'watched', filmId: 'Q1' }));
		await runLibraryAction(db, 'a', parseLibraryAction({ action: 'watched', filmId: 'Q1' }));
		await runLibraryAction(db, 'b', parseLibraryAction({ action: 'watched', filmId: 'Q1' }));
		const r = await runLibraryAction(
			db,
			'a',
			parseLibraryAction({ action: 'unwatch', filmId: 'Q1', userId: 'b' })
		);
		expect(r).toEqual({ ok: true, removed: 2 });
		expect((await getLibrary(db, 'a')).watched).toHaveLength(0);
		expect((await getLibrary(db, 'b')).watched).toHaveLength(1);
	});
	it('rating null clears a rating', async () => {
		await runLibraryAction(
			db,
			'a',
			parseLibraryAction({ action: 'rating', filmId: 'Q1', rating: 8 })
		);
		expect((await getLibrary(db, 'a')).rated).toHaveLength(1);
		await runLibraryAction(
			db,
			'a',
			parseLibraryAction({ action: 'rating', filmId: 'Q1', rating: null })
		);
		expect((await getLibrary(db, 'a')).rated).toHaveLength(0);
	});

	it('reaction, view and reset-preferences act on the session user only', async () => {
		await runLibraryAction(
			db,
			'a',
			parseLibraryAction({ action: 'reaction', filmId: 'Q1', reaction: 'like', userId: 'b' })
		);
		await runLibraryAction(db, 'a', parseLibraryAction({ action: 'view', filmId: 'Q1' }));
		const rows = async (u: string) =>
			(await db.select().from(userSignal).where(eq(userSignal.userId, u)))
				.map((r) => r.kind)
				.sort();
		expect(await rows('a')).toEqual(['like', 'view']);
		expect(await rows('b')).toEqual([]);
		await runLibraryAction(db, 'a', parseLibraryAction({ action: 'reset-preferences' }));
		expect(await rows('a')).toEqual([]);
		expect(await rows('b')).toEqual([]);
	});
});
