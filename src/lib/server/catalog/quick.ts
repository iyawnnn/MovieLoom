// Quick view data: what a visitor needs to decide about a film without leaving the page. Verified catalog fields only,
// nothing generated. Art is withheld for a Mature film unless the viewer opted in (the answer may sit in a shared cache).
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { FilmState } from '../../library-client';
import { getReaction } from '../personal/store';
import type { FilmRating } from '../../types';
import { credits, filmText, films, library, people, watchEvents } from '../db/schema';
import type { Db } from '../db/types';
import { imageKey, summaryCols, toSummary } from './common';
import { imageUrl } from './images';
import { trailerQuery } from './film';
import { tmdbInfo } from './tmdb';

const LEAD_MAX = 620;
const CAST_SHOWN = 5;

export interface QuickView {
	id: string;
	title: string;
	titleOriginal: string | null;
	year: number | null;
	runtime: number | null;
	genres: string[];
	mature: boolean;
	/** The provider's audience score (named, with its vote count) and the US age rating, when known. */
	rating: FilmRating | null;
	certification: string | null;
	posterUrl: string | null;
	backdropUrl: string | null;
	/** TMDB's overview while TMDB is on, else the Wikipedia lead (CC BY-SA, with its page link), otherwise the catalog's own one-line description. */
	synopsis: {
		text: string;
		source: 'tmdb' | 'wikipedia' | 'catalog';
		url?: string;
		license?: string;
	} | null;
	directors: string[];
	/** Billing order, with a portrait where TMDB has one. */
	cast: { name: string; photoUrl: string | null }[];
	/** English title artwork; null when there is none. */
	logoUrl: string | null;
	/** A verified trailer is on file, so the button can be offered. */
	hasTrailer: boolean;
}

const clipLead = (text: string) => {
	const t = text.replace(/\s+/g, ' ').trim();
	if (t.length <= LEAD_MAX) return t;
	const cut = t.slice(0, LEAD_MAX);
	const stop = cut.lastIndexOf('. ');
	return stop > LEAD_MAX / 2 ? cut.slice(0, stop + 1) : cut.slice(0, cut.lastIndexOf(' ')) + '…';
};

export async function getQuickView(db: Db, id: string): Promise<QuickView | null> {
	const [row] = await db
		.select({
			...summaryCols,
			synopsis: films.synopsis,
			runtime: films.runtime,
			logo: imageKey('logo')
		})
		.from(films)
		.where(eq(films.id, id));
	// Tier C and unknown ids look the same.
	if (!row || row.tier === 'C') return null;
	const [lead] = await db
		.select({ lead: filmText.lead, url: filmText.pageUrl, license: filmText.license })
		.from(filmText)
		.where(eq(filmText.filmId, id));
	const people_ = await db
		.select({ name: people.name, role: credits.role })
		.from(credits)
		.innerJoin(people, eq(people.id, credits.personId))
		.where(and(eq(credits.filmId, id), inArray(credits.role, ['director', 'cast'])))
		.orderBy(sql`${credits.billing} asc nulls last`, asc(people.name), asc(people.id));
	const [tmdb, playable] = await Promise.all([tmdbInfo(db, id), trailerQuery(db, id)]);
	const { synopsis, runtime, logo, ...rest } = row;
	const s = toSummary(rest);
	const text = lead?.lead.trim();
	return {
		id: s.id,
		title: s.title,
		titleOriginal: s.titleOriginal,
		year: s.year,
		runtime,
		genres: s.genres.length ? s.genres : (tmdb?.genres ?? []),
		mature: s.mature,
		rating: s.rating ?? null,
		certification: s.certification ?? null,
		posterUrl: s.posterUrl,
		backdropUrl: s.backdropUrl,
		synopsis: tmdb?.overview
			? { text: clipLead(tmdb.overview), source: 'tmdb' }
			: text
				? { text: clipLead(text), source: 'wikipedia', url: lead.url, license: lead.license }
				: synopsis?.trim()
					? { text: synopsis.trim().slice(0, LEAD_MAX), source: 'catalog' }
					: null,
		directors: people_.some((p) => p.role === 'director')
			? people_.filter((p) => p.role === 'director').map((p) => p.name)
			: (tmdb?.directors ?? []),
		cast: tmdb?.billed.length
			? tmdb.billed.slice(0, CAST_SHOWN).map(({ name, photoUrl }) => ({ name, photoUrl }))
			: people_
					.filter((p) => p.role === 'cast')
					.slice(0, CAST_SHOWN)
					.map((p) => ({ name: p.name, photoUrl: null })),
		// Logos exist only on TMDB's CDN, so the kind passed here is never used for a path of ours.
		logoUrl: imageUrl(s.id, 'poster', logo),
		hasTrailer: playable.length > 0
	};
}

/** One film's library state for one user (the film page and the quick view both show it). */
export async function filmLibraryState(db: Db, userId: string, filmId: string): Promise<FilmState> {
	const [[row], [seen]] = await Promise.all([
		db
			.select({ watchlist: library.watchlist, favorite: library.favorite, rating: library.rating })
			.from(library)
			.where(and(eq(library.userId, userId), eq(library.filmId, filmId))),
		db
			.select({ id: watchEvents.id })
			.from(watchEvents)
			.where(and(eq(watchEvents.userId, userId), eq(watchEvents.filmId, filmId)))
			.limit(1)
	]);
	return {
		watchlist: row?.watchlist ?? false,
		favorite: row?.favorite ?? false,
		rating: row?.rating ?? null,
		watched: !!seen,
		reaction: await getReaction(db, userId, filmId)
	};
}

/** The trailer, only when asked for. Tier C and unknown films have none. */
export async function getTrailer(db: Db, id: string) {
	const [film] = await db
		.select({ tier: films.tier, mature: films.mature })
		.from(films)
		.where(eq(films.id, id));
	if (!film || film.tier === 'C') return null;
	const [t] = await trailerQuery(db, id);
	return t ? { videoId: t.videoId, status: t.status as 'official' | 'filmmaker' } : null;
}
