// Reads and writes of the small taste signals (migration 0012). Every statement is keyed by user_id, so one account can neither
// read nor change another's. Nothing here stores text a viewer typed: a signal is a film and a kind, an interest is a theme name.
import { and, eq, sql } from 'drizzle-orm';
import { library, userInterest, userSignal, userTaste, watchEvents, films } from '../db/schema';
import type { Db } from '../db/types';
import type { Interaction } from './model';

export type Reaction = 'like' | 'dislike';
export const CASUAL_KINDS = ['view', 'search'] as const;
const FACET = /^(genre|concept|origin):[a-z0-9 _-]{1,40}$/;
/** An interest stops growing here, so a long run on one theme cannot drown out everything else. */
const INTEREST_CAP = 6;
const INTEREST_HALF_LIFE_DAYS = 30;
const DAY = 86_400_000;

async function assertFilm(db: Db, filmId: string) {
	const [f] = await db
		.select({ id: films.id })
		.from(films)
		.where(and(eq(films.id, filmId), sql`${films.tier} <> 'C'`));
	if (!f) throw new Error('unknown film');
}

/** The one explicit reaction to a film: like, dislike, or none (null). Choosing one replaces the other. */
export async function setReaction(
	db: Db,
	userId: string,
	filmId: string,
	reaction: Reaction | null
) {
	await assertFilm(db, filmId);
	await db
		.delete(userSignal)
		.where(
			and(
				eq(userSignal.userId, userId),
				eq(userSignal.filmId, filmId),
				sql`${userSignal.kind} in ('like', 'dislike')`
			)
		);
	if (reaction)
		await db
			.insert(userSignal)
			.values({ userId, filmId, kind: reaction, count: 1 })
			.onConflictDoNothing();
}

/** A casual signal (opened a film, found it by searching): counted, never replaced. */
export async function recordCasual(
	db: Db,
	userId: string,
	filmId: string,
	kind: (typeof CASUAL_KINDS)[number]
) {
	await assertFilm(db, filmId);
	await db
		.insert(userSignal)
		.values({ userId, filmId, kind, count: 1 })
		.onConflictDoUpdate({
			target: [userSignal.userId, userSignal.filmId, userSignal.kind],
			set: { count: sql`least(${userSignal.count} + 1, 50)`, updatedAt: sql`now()` }
		});
}

/** Themes the viewer asked the assistant for. Unknown shapes are ignored, so a client cannot store free text here. */
export async function recordInterests(db: Db, userId: string, facets: string[]) {
	const clean = [...new Set(facets.filter((f) => FACET.test(f)))].slice(0, 6);
	for (const facet of clean)
		await db
			.insert(userInterest)
			.values({ userId, facet, score: 1 })
			.onConflictDoUpdate({
				target: [userInterest.userId, userInterest.facet],
				// Decay what was there by its age, then add one: a theme asked about often stays strong, an old one fades.
				set: {
					score: sql`least(${userInterest.score} * power(0.5, extract(epoch from now() - ${userInterest.updatedAt}) / ${INTEREST_HALF_LIFE_DAYS * 86400}) + 1, ${INTEREST_CAP})`,
					updatedAt: sql`now()`
				}
			});
}

/** Forget what was learned: delete the signals and interests, and ignore every older library signal when recommending. */
export async function resetPreferences(db: Db, userId: string) {
	await db.delete(userSignal).where(eq(userSignal.userId, userId));
	await db.delete(userInterest).where(eq(userInterest.userId, userId));
	await db
		.insert(userTaste)
		.values({ userId, resetAt: new Date() })
		.onConflictDoUpdate({ target: userTaste.userId, set: { resetAt: new Date() } });
}

export interface Signals {
	interactions: Interaction[];
	/** Decayed interest score per facet. */
	interests: Map<string, number>;
	resetAt: Date | null;
	/** Every film the viewer has watched: left out of discovery whatever a reset says. */
	watched: Set<string>;
	/** Films already in the viewer's library (favorite, rated, being watched or on the watchlist): known, so not "discovered". */
	saved: Set<string>;
	disliked: Set<string>;
	reaction: Map<string, Reaction>;
}

export async function loadSignals(db: Db, userId: string, now = new Date()): Promise<Signals> {
	const [lib, events, sig, interests, taste] = await Promise.all([
		db.select().from(library).where(eq(library.userId, userId)).limit(2000),
		db
			.select({ filmId: watchEvents.filmId, at: watchEvents.createdAt })
			.from(watchEvents)
			.where(eq(watchEvents.userId, userId))
			.limit(4000),
		db.select().from(userSignal).where(eq(userSignal.userId, userId)).limit(4000),
		db.select().from(userInterest).where(eq(userInterest.userId, userId)).limit(200),
		db.select().from(userTaste).where(eq(userTaste.userId, userId))
	]);
	const interactions: Interaction[] = [];
	for (const r of lib) {
		if (r.favorite) interactions.push({ filmId: r.filmId, kind: 'favorite', at: r.updatedAt });
		if (r.rating != null)
			interactions.push({ filmId: r.filmId, kind: 'rating', value: r.rating, at: r.updatedAt });
		// Being in the middle of a show says as much as saving one.
		if (r.watchlist || r.watching)
			interactions.push({ filmId: r.filmId, kind: 'watchlist', at: r.updatedAt });
	}
	for (const e of events) interactions.push({ filmId: e.filmId, kind: 'watched', at: e.at });
	const reaction = new Map<string, Reaction>();
	for (const s of sig) {
		if (s.kind === 'like' || s.kind === 'dislike') reaction.set(s.filmId, s.kind);
		interactions.push({
			filmId: s.filmId,
			kind: s.kind as Interaction['kind'],
			value: s.count,
			at: s.updatedAt
		});
	}
	const resetAt = taste[0]?.resetAt ?? null;
	const decayed = new Map<string, number>();
	for (const i of interests) {
		if (resetAt && i.updatedAt < resetAt) continue;
		decayed.set(
			i.facet,
			i.score * 0.5 ** ((now.getTime() - i.updatedAt.getTime()) / DAY / INTEREST_HALF_LIFE_DAYS)
		);
	}
	return {
		interactions,
		interests: decayed,
		resetAt,
		watched: new Set(events.map((e) => e.filmId)),
		saved: new Set(
			lib
				.filter((r) => r.favorite || r.rating != null || r.watchlist || r.watching)
				.map((r) => r.filmId)
		),
		disliked: new Set([...reaction].filter(([, v]) => v === 'dislike').map(([k]) => k)),
		reaction
	};
}

/** The viewer's reaction to one film, for the film page. */
export async function getReaction(
	db: Db,
	userId: string,
	filmId: string
): Promise<Reaction | null> {
	const rows = await db
		.select({ kind: userSignal.kind })
		.from(userSignal)
		.where(
			and(
				eq(userSignal.userId, userId),
				eq(userSignal.filmId, filmId),
				sql`${userSignal.kind} in ('like', 'dislike')`
			)
		);
	const k = rows[0]?.kind;
	return k === 'like' || k === 'dislike' ? k : null;
}
