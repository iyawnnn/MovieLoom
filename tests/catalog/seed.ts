// Synthetic rows for catalog tests: ids like 'Q1', titles like 'Film 1'. No real film data.
import {
	canon,
	credits,
	films,
	images,
	people,
	related,
	series,
	seriesMembers,
	trailers
} from '../../src/lib/server/db/schema';
import type { Db } from '../../src/lib/server/db/types';

export const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);

type Film = typeof films.$inferInsert;
export async function addFilm(db: Db, id: string, over: Partial<Film> = {}) {
	const titleOriginal = over.titleOriginal ?? `Film ${id.slice(1)}`;
	await db.insert(films).values({
		id,
		titleOriginal,
		searchText: titleOriginal.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(),
		tier: 'A',
		year: 2000,
		genres: ['Drama'],
		...over
	});
}

export const addPerson = (db: Db, id: string, name: string) =>
	db.insert(people).values({
		id,
		name,
		searchText: name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
	});

export const addCredit = (
	db: Db,
	filmId: string,
	personId: string,
	role: 'director' | 'cast' | 'writer',
	billing?: number
) => db.insert(credits).values({ filmId, personId, role, billing });

// A stored provider reference; the page then carries the same-origin /art path, never this URL.
export const addImage = (db: Db, filmId: string, kind: 'poster' | 'backdrop') =>
	db.insert(images).values({
		filmId,
		kind,
		provider: 'trakt',
		sourceUrl: `https://media.trakt.tv/movies/${filmId.slice(1)}/medium/${kind}.webp`
	});

export const addTrailer = (
	db: Db,
	filmId: string,
	status: 'official' | 'filmmaker' | 'unverified',
	validatedAt: Date | null,
	videoId = `v-${filmId}`
) => db.insert(trailers).values({ filmId, videoId, status, validatedAt, origin: 'trakt' });

export const addCanon = (db: Db, filmId: string, reason = 'Listed in a canon source') =>
	db.insert(canon).values({ filmId, reason, sourceUrl: 'https://example.test/canon' });

export const addRelated = (
	db: Db,
	filmId: string,
	relatedId: string,
	score = 1,
	source: 'wikidata' | 'trakt' = 'wikidata'
) => db.insert(related).values({ filmId, relatedId, source, score });

export async function addSeries(
	db: Db,
	id: string,
	name: string,
	members: { filmId: string; ordinal?: number }[]
) {
	await db.insert(series).values({ id, name });
	await db.insert(seriesMembers).values(
		members.map((m) => ({
			seriesId: id,
			filmId: m.filmId,
			ordinal: m.ordinal ?? null,
			verified: m.ordinal !== undefined,
			sourceUrl: m.ordinal !== undefined ? 'https://example.test/order' : null
		}))
	);
}
