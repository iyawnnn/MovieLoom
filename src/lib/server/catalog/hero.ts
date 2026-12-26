// What the home hero shows beside each film's still: a short overview, the English title artwork and whether a verified
// trailer can be played. Data only, never hand-picked.
import { and, inArray, isNotNull, sql } from 'drizzle-orm';
import type { Db } from '../db/types';
import { films, trailers } from '../db/schema';
import type { HeroFilm } from '../../types';
import { imageKey } from './common';
import { imageUrl } from './images';
import { getPickDetails } from './pick-detail';
import { freshTrailer } from './film';

export type HeroDetail = Pick<HeroFilm, 'overview' | 'logoUrl' | 'hasTrailer'>;

export async function getHeroDetails(db: Db, ids: string[]): Promise<Record<string, HeroDetail>> {
	if (!ids.length) return {};
	const [text, logos, playable] = await Promise.all([
		getPickDetails(db, ids),
		db
			.select({ id: films.id, logo: imageKey('logo') })
			.from(films)
			.where(and(inArray(films.id, ids), isNotNull(sql`${imageKey('logo')}`))),
		db
			.selectDistinct({ id: trailers.filmId })
			.from(trailers)
			.where(and(inArray(trailers.filmId, ids), freshTrailer()))
	]);
	const logo = new Map(logos.map((r) => [r.id, r.logo]));
	const has = new Set(playable.map((r) => r.id));
	return Object.fromEntries(
		ids.map((id) => [
			id,
			{
				overview: text[id]?.overview ?? null,
				// Logos exist only on TMDB's CDN, so the kind passed here is never used for a path of ours.
				logoUrl: imageUrl(id, 'poster', logo.get(id)),
				hasTrailer: has.has(id)
			}
		])
	);
}
