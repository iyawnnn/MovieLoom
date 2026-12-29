// User library logic. userId always comes from the server session, never from client input.
// No db.transaction: neon-http has none, so every write is one upsert/statement or a re-runnable sequence.
import { exportConversations } from '../companion/legacy-chats';
import { and, asc, count, desc, eq, inArray, like, max, ne, or, sql, type SQL } from 'drizzle-orm';
import { films, library, usage, user, userInterest, userSignal, watchEvents } from '../db/schema';
import type { FilmState } from '../../library-client';
import type { Db } from '../db/types';
import { summaryCols, toSummary } from '../catalog/common';

async function assertFilm(db: Db, filmId: string) {
	// Tier C (adult signal) films are never served, so they cannot be saved either (a crafted POST would list one).
	const [f] = await db
		.select({ kind: films.kind })
		.from(films)
		.where(and(eq(films.id, filmId), ne(films.tier, 'C')));
	if (!f) throw new Error('unknown film');
	return f.kind;
}

async function upsert(
	db: Db,
	userId: string,
	filmId: string,
	set: Partial<{ watchlist: boolean; watching: boolean; favorite: boolean; rating: number | null }>
) {
	await assertFilm(db, filmId);
	await db
		.insert(library)
		.values({ userId, filmId, ...set })
		.onConflictDoUpdate({
			target: [library.userId, library.filmId],
			set: { ...set, updatedAt: sql`now()` }
		});
}

export const setWatchlist = (db: Db, userId: string, filmId: string, on: boolean) =>
	upsert(db, userId, filmId, { watchlist: on, ...(on ? { watching: false } : {}) });

/** The viewer is in the middle of this show. Set by hand for the whole show; what they watched before stays in the log. */
export async function setWatching(db: Db, userId: string, filmId: string, on: boolean) {
	if ((await assertFilm(db, filmId)) !== 'show') throw new Error('not a show');
	await upsert(db, userId, filmId, { watching: on, ...(on ? { watchlist: false } : {}) });
}

export const setFavorite = (db: Db, userId: string, filmId: string, on: boolean) =>
	upsert(db, userId, filmId, { favorite: on });

export async function setRating(db: Db, userId: string, filmId: string, rating: number | null) {
	if (rating !== null && !(Number.isInteger(rating) && rating >= 1 && rating <= 10)) {
		throw new Error('invalid rating');
	}
	await upsert(db, userId, filmId, { rating });
}

/** A person's watch log never needs more; the cap stops a loop from growing the database and the export without bound. */
export const MAX_WATCH_EVENTS = 5000;

export async function markWatched(db: Db, userId: string, filmId: string, watchedOn?: string) {
	await assertFilm(db, filmId);
	const [n] = await db
		.select({ n: count() })
		.from(watchEvents)
		.where(eq(watchEvents.userId, userId));
	if (n.n >= MAX_WATCH_EVENTS) throw new Error('watch log full');
	const [ev] = await db
		.insert(watchEvents)
		.values({ userId, filmId, watchedOn: watchedOn ?? null })
		.returning({ id: watchEvents.id });
	await upsert(db, userId, filmId, { watchlist: false, watching: false });
	return { eventId: ev.id };
}

export async function undoWatched(
	db: Db,
	userId: string,
	eventId: number,
	opts: { restoreWatchlist?: boolean; restoreWatching?: boolean } = {}
) {
	const [ev] = await db
		.delete(watchEvents)
		.where(and(eq(watchEvents.id, eventId), eq(watchEvents.userId, userId)))
		.returning({ filmId: watchEvents.filmId });
	if (!ev) return false;
	if (opts.restoreWatching && (await assertFilm(db, ev.filmId)) === 'show')
		await setWatching(db, userId, ev.filmId, true);
	else if (opts.restoreWatchlist) await setWatchlist(db, userId, ev.filmId, true);
	return true;
}

/** Removes every watched event for one film (the library's "unmark watched"). Returns how many were removed. */
export async function unwatchFilm(db: Db, userId: string, filmId: string) {
	const gone = await db
		.delete(watchEvents)
		.where(and(eq(watchEvents.userId, userId), eq(watchEvents.filmId, filmId)))
		.returning({ id: watchEvents.id });
	return gone.length;
}

export async function getLibrary(db: Db, userId: string) {
	const flagged = (flag: SQL) =>
		db
			.select({ ...summaryCols, myRating: library.rating })
			.from(library)
			.innerJoin(films, eq(films.id, library.filmId))
			.where(and(eq(library.userId, userId), flag, ne(films.tier, 'C')))
			.orderBy(desc(library.updatedAt), asc(films.id));
	const [watchlist, watching, favorites, rated, watched] = await Promise.all([
		flagged(eq(library.watchlist, true)),
		flagged(eq(library.watching, true)),
		flagged(eq(library.favorite, true)),
		flagged(sql`${library.rating} is not null`),
		db
			.select({ ...summaryCols, count: count(), last: max(watchEvents.watchedOn) })
			.from(watchEvents)
			.innerJoin(films, eq(films.id, watchEvents.filmId))
			.leftJoin(library, and(eq(library.filmId, films.id), eq(library.userId, userId)))
			// A show being watched again is under Watching until it is finished.
			.where(
				and(
					eq(watchEvents.userId, userId),
					ne(films.tier, 'C'),
					sql`${library.watching} is not true`
				)
			)
			.groupBy(films.id)
			.orderBy(desc(max(watchEvents.createdAt)), asc(films.id))
	]);
	return {
		watchlist: watchlist.map(toSummary),
		watching: watching.map(toSummary),
		favorites: favorites.map(toSummary),
		// `rating` on a summary is the audience's score; this one is the viewer's.
		rated: rated.map((r) => ({ ...toSummary(r), myRating: r.myRating })),
		watched: watched.map((r) => ({ ...toSummary(r), count: r.count, last: r.last }))
	};
}

/** The flags of every title this account has touched: small enough to send once and keep for the tab. */
export async function libraryStates(db: Db, userId: string): Promise<Record<string, FilmState>> {
	const [rows, seen] = await Promise.all([
		db
			.select({
				id: library.filmId,
				watchlist: library.watchlist,
				watching: library.watching,
				favorite: library.favorite,
				rating: library.rating
			})
			.from(library)
			.where(eq(library.userId, userId)),
		db
			.selectDistinct({ id: watchEvents.filmId })
			.from(watchEvents)
			.where(eq(watchEvents.userId, userId))
	]);
	const none = { watchlist: false, watching: false, favorite: false, rating: null };
	const out: Record<string, FilmState> = {};
	for (const { id, ...r } of rows) out[id] = { ...r, watched: false };
	for (const { id } of seen) out[id] = { ...(out[id] ?? none), watched: true };
	return out;
}

export async function exportUser(db: Db, userId: string) {
	const [libraryRows, events, signals, interests] = await Promise.all([
		db.select().from(library).where(eq(library.userId, userId)),
		db.select().from(watchEvents).where(eq(watchEvents.userId, userId)),
		db.select().from(userSignal).where(eq(userSignal.userId, userId)),
		db.select().from(userInterest).where(eq(userInterest.userId, userId))
	]);
	// Saved chats are the person's data too. A database that has not been migrated yet has none to give.
	const chats = await exportConversations(db, userId).catch(() => ({
		conversations: [],
		messages: []
	}));
	// Dates become ISO strings so the result is plain JSON.
	return JSON.parse(
		JSON.stringify({ library: libraryRows, watchEvents: events, signals, interests, ...chats })
	) as {
		library: Record<string, unknown>[];
		watchEvents: Record<string, unknown>[];
		signals: Record<string, unknown>[];
		interests: Record<string, unknown>[];
		conversations: Record<string, unknown>[];
		messages: Record<string, unknown>[];
	};
}

export async function deleteAccount(db: Db, userId: string) {
	// Usage first: safe to re-run if the user delete then fails.
	// Every counter keyed by this user: AI turns, lookups, embeddings and asks, each with its per-minute variants (`@HH:mm`).
	const mine = ['user:', 'lookup:user:', 'embed:user:', 'ask-user:'].map((p) => p + userId);
	await db
		.delete(usage)
		.where(
			or(
				inArray(usage.scope, mine),
				...mine.map((m) => like(usage.scope, `${m.replace(/[\\%_]/g, '\\$&')}@%`))
			)
		);
	await db.delete(user).where(eq(user.id, userId));
}
