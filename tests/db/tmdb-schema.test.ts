import { asc, eq } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { filmTmdb, films, images } from '../../src/lib/server/db/schema';
import { addFilm } from '../catalog/seed';
import { testDb } from '../helpers/db';

it('migration 0009: tmdb artwork sorts before trakt, only image.tmdb.org is accepted, the film link cascades', async () => {
	const { db, close } = await testDb();
	await addFilm(db, 'Q1');
	await db.insert(images).values([
		{
			filmId: 'Q1',
			kind: 'poster',
			provider: 'trakt',
			sourceUrl: 'https://media.trakt.tv/a/p.webp'
		},
		{
			filmId: 'Q1',
			kind: 'poster',
			provider: 'tmdb',
			sourceUrl: 'https://image.tmdb.org/t/p/w500/p.jpg'
		}
	]);
	const [first] = await db
		.select({ p: images.provider })
		.from(images)
		.orderBy(asc(images.provider));
	expect(first.p).toBe('tmdb');
	await expect(
		db.insert(images).values({
			filmId: 'Q1',
			kind: 'backdrop',
			provider: 'tmdb',
			sourceUrl: 'https://evil.example/t/p/w500/p.jpg'
		})
	).rejects.toThrow();
	await db.insert(filmTmdb).values({ filmId: 'Q1', tmdbId: 42, overview: 'x' });
	await db.update(films).set({ tmdbId: 42 }).where(eq(films.id, 'Q1'));
	await db.delete(films);
	expect(await db.select().from(filmTmdb)).toHaveLength(0);
	await close();
});
