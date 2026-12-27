// Request parsing and dispatch for the library API. The userId comes from the server session, never from the body.
import type { Db } from '../db/types';
import {
	markWatched,
	setFavorite,
	setRating,
	setWatching,
	setWatchlist,
	undoWatched,
	unwatchFilm
} from './index';
import { recordCasual, resetPreferences, setReaction } from '../personal/store';

export type LibraryAction =
	| { action: 'watchlist' | 'watching' | 'favorite'; filmId: string; on: boolean }
	| { action: 'rating'; filmId: string; rating: number | null }
	| { action: 'watched'; filmId: string; watchedOn?: string }
	| { action: 'unwatch'; filmId: string }
	| { action: 'undo-watched'; eventId: number; restoreWatchlist: boolean; restoreWatching: boolean }
	/** "More like this" / "Not for me" (null clears it). Optional: nothing requires a reaction. */
	| { action: 'reaction'; filmId: string; reaction: 'like' | 'dislike' | null }
	/** The viewer opened this film: a casual taste signal. */
	| { action: 'view'; filmId: string }
	/** Forget what recommendations learned; the library is untouched. */
	| { action: 'reset-preferences' };

export class BadRequest extends Error {}

export const FILM_ID = /^((?:Q|T|TV)\d{1,12}|ml:[a-z0-9-]{1,80})$/; // T, TV: a film or show only TMDB lists

/** Strict: unknown actions, extra shapes and wrong types are rejected, not coerced. */
export function parseLibraryAction(body: unknown): LibraryAction {
	if (typeof body !== 'object' || body === null || Array.isArray(body))
		throw new BadRequest('body');
	const b = body as Record<string, unknown>;
	const filmId = () => {
		if (typeof b.filmId !== 'string' || !FILM_ID.test(b.filmId)) throw new BadRequest('filmId');
		return b.filmId;
	};
	switch (b.action) {
		case 'watchlist':
		case 'watching':
		case 'favorite':
			if (typeof b.on !== 'boolean') throw new BadRequest('on');
			return { action: b.action, filmId: filmId(), on: b.on };
		case 'rating':
			if (
				b.rating !== null &&
				!(Number.isInteger(b.rating) && (b.rating as number) >= 1 && (b.rating as number) <= 10)
			)
				throw new BadRequest('rating');
			return { action: 'rating', filmId: filmId(), rating: b.rating as number | null };
		case 'watched': {
			const d = b.watchedOn;
			if (
				d !== undefined &&
				!(typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)))
			)
				throw new BadRequest('watchedOn');
			return { action: 'watched', filmId: filmId(), watchedOn: d };
		}
		case 'unwatch':
			return { action: 'unwatch', filmId: filmId() };
		case 'undo-watched':
			if (!Number.isInteger(b.eventId) || (b.eventId as number) < 1)
				throw new BadRequest('eventId');
			return {
				action: 'undo-watched',
				eventId: b.eventId as number,
				restoreWatchlist: b.restoreWatchlist === true,
				restoreWatching: b.restoreWatching === true
			};
		case 'reaction':
			if (b.reaction !== null && b.reaction !== 'like' && b.reaction !== 'dislike')
				throw new BadRequest('reaction');
			return { action: 'reaction', filmId: filmId(), reaction: b.reaction };
		case 'view':
			return { action: 'view', filmId: filmId() };
		case 'reset-preferences':
			return { action: 'reset-preferences' };
		default:
			throw new BadRequest('action');
	}
}

export async function runLibraryAction(
	db: Db,
	userId: string,
	a: LibraryAction
): Promise<Record<string, unknown>> {
	switch (a.action) {
		case 'watchlist':
			await setWatchlist(db, userId, a.filmId, a.on);
			return { ok: true };
		case 'watching':
			await setWatching(db, userId, a.filmId, a.on);
			return { ok: true };
		case 'favorite':
			await setFavorite(db, userId, a.filmId, a.on);
			return { ok: true };
		case 'rating':
			await setRating(db, userId, a.filmId, a.rating);
			return { ok: true };
		case 'watched':
			return { ok: true, ...(await markWatched(db, userId, a.filmId, a.watchedOn)) };
		case 'unwatch':
			return { ok: true, removed: await unwatchFilm(db, userId, a.filmId) };
		case 'reaction':
			await setReaction(db, userId, a.filmId, a.reaction);
			return { ok: true };
		case 'view':
			await recordCasual(db, userId, a.filmId, 'view');
			return { ok: true };
		case 'reset-preferences':
			await resetPreferences(db, userId);
			return { ok: true };
		case 'undo-watched':
			return {
				ok: await undoWatched(db, userId, a.eventId, a)
			};
	}
}
