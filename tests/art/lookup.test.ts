import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createArtLookup } from '../../src/lib/server/art/lookup';
import { images } from '../../src/lib/server/db/schema';
import { addFilm } from '../catalog/seed';
import { testDb } from '../helpers/db';

const { db, close } = await testDb();
afterAll(close);
const lookup = createArtLookup(db);
const U = 'https://media.trakt.tv/movies/1/medium/poster.webp';

beforeEach(async () => {
	await db.delete(images);
});

describe('art lookup', () => {
	it('returns the stored source URL for a visible film', async () => {
		await addFilm(db, 'Q1');
		await db
			.insert(images)
			.values({ filmId: 'Q1', kind: 'poster', provider: 'trakt', sourceUrl: U });
		expect(await lookup('Q1', 'poster')).toBe(U);
		expect(await lookup('Q1', 'backdrop')).toBeNull();
		expect(await lookup('Q2', 'poster')).toBeNull();
	});
	it('never returns artwork for a tier C film', async () => {
		await addFilm(db, 'Q3', { tier: 'C' });
		await db
			.insert(images)
			.values({ filmId: 'Q3', kind: 'poster', provider: 'trakt', sourceUrl: U });
		expect(await lookup('Q3', 'poster')).toBeNull();
	});
	it('ignores a legacy row that has only a Blob key', async () => {
		await addFilm(db, 'Q4');
		await db
			.insert(images)
			.values({ filmId: 'Q4', kind: 'poster', provider: 'trakt', blobKey: 'art/Q4/poster.webp' });
		expect(await lookup('Q4', 'poster')).toBeNull();
	});
	it('refuses to store a source on a host outside the allowlist (database CHECK)', async () => {
		await addFilm(db, 'Q5');
		for (const bad of [
			'https://evil.example/a.webp',
			'http://media.trakt.tv/a.webp',
			'https://media.trakt.tv/a.webp?x=1'
		])
			await expect(
				db
					.insert(images)
					.values({ filmId: 'Q5', kind: 'poster', provider: 'trakt', sourceUrl: bad })
			).rejects.toThrow();
	});
});
