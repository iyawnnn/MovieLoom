// CP-02 acceptance: migrations apply cleanly to an empty database and are re-runnable, constraints hold,
// deleting a user or a film cascades, and trigram + unaccent search ranks the right film first.
// Runs on PGlite (in-process Postgres with the same extensions). It is a stand-in until a Neon `dev` branch exists;
// the same migrations must be re-run there (PROGRESS.md CP-02).
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { fuzzystrmatch } from '@electric-sql/pglite/contrib/fuzzystrmatch';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../../src/lib/server/db/schema';

const client = new PGlite({ extensions: { pg_trgm, unaccent, fuzzystrmatch } });
const db = drizzle(client, { schema: s });

/** SQLSTATE of a failed statement (drizzle wraps the driver error in `cause`). */
async function pgCode(run: Promise<unknown>): Promise<string | undefined> {
	try {
		await run;
	} catch (e) {
		const err = e as { code?: string; cause?: { code?: string } };
		return err.cause?.code ?? err.code;
	}
	return undefined;
}
const UNIQUE = '23505';
const CHECK = '23514';

const film = (id: string, over: Partial<typeof s.films.$inferInsert> = {}) => ({
	id,
	titleOriginal: `Film ${id}`,
	...over
});
const count = async (table: string, where = sql`true`) => {
	const r = await db.execute<{ n: number }>(
		sql`select count(*)::int as n from ${sql.identifier(table)} where ${where}`
	);
	return r.rows[0].n;
};

beforeAll(async () => {
	await migrate(db, { migrationsFolder: 'drizzle' });
});
afterAll(() => client.close());

describe('migrations', () => {
	it('apply to an empty database and create every table', async () => {
		const r = await db.execute<{ table_name: string }>(
			sql`select table_name from information_schema.tables where table_schema = 'public'`
		);
		const names = r.rows.map((x) => x.table_name);
		for (const t of [
			'films',
			'people',
			'credits',
			'series_members',
			'images',
			'trailers',
			'channels',
			'canon',
			'related',
			'match_review',
			'library',
			'watch_events',
			'usage',
			'job_runs',
			'user',
			'session',
			'account',
			'verification'
		]) {
			expect(names).toContain(t);
		}
	});

	it('are re-runnable without error or duplicate rows', async () => {
		const before = await db.execute<{ n: number }>(
			sql`select count(*)::int as n from drizzle.__drizzle_migrations`
		);
		await migrate(db, { migrationsFolder: 'drizzle' });
		const after = await db.execute<{ n: number }>(
			sql`select count(*)::int as n from drizzle.__drizzle_migrations`
		);
		expect(after.rows[0].n).toBe(before.rows[0].n);
		expect(before.rows[0].n).toBe(11);
	});
});

describe('constraints', () => {
	it('rejects a second film with the same IMDb or Trakt id, but allows many nulls', async () => {
		await db
			.insert(s.films)
			.values([film('Q1', { imdbId: 'tt1', traktId: 11 }), film('Q2'), film('Q3')]);
		expect(await pgCode(db.insert(s.films).values(film('Q4', { imdbId: 'tt1' })))).toBe(UNIQUE);
		expect(await pgCode(db.insert(s.films).values(film('Q5', { traktId: 11 })))).toBe(UNIQUE);
	});

	it('keeps one library row per user and film, and a rating in 1 to 10 or null', async () => {
		await db.insert(s.user).values({ id: 'u1', name: 'U', email: 'u1@example.invalid' });
		await db.insert(s.library).values({ userId: 'u1', filmId: 'Q2', rating: 8 });
		expect(await pgCode(db.insert(s.library).values({ userId: 'u1', filmId: 'Q2' }))).toBe(UNIQUE);
		expect(
			await pgCode(db.insert(s.library).values({ userId: 'u1', filmId: 'Q3', rating: 0 }))
		).toBe(CHECK);
		expect(
			await pgCode(db.insert(s.library).values({ userId: 'u1', filmId: 'Q3', rating: 11 }))
		).toBe(CHECK);
		await db
			.insert(s.library)
			.values({ userId: 'u1', filmId: 'Q3', rating: null, watchlist: true });
		expect(await count('library', sql`user_id = 'u1'`)).toBe(2);
	});

	it('requires an ordinal and a source before a series step can be marked verified', async () => {
		await db.insert(s.series).values({ id: 'S1', name: 'Series' });
		expect(
			await pgCode(
				db.insert(s.seriesMembers).values({ seriesId: 'S1', filmId: 'Q1', verified: true })
			)
		).toBe(CHECK);
		await db.insert(s.seriesMembers).values({
			seriesId: 'S1',
			filmId: 'Q1',
			verified: true,
			ordinal: 1,
			sourceUrl: 'https://example.invalid/s'
		});
		await db.insert(s.seriesMembers).values({ seriesId: 'S1', filmId: 'Q2' });
		expect(await count('series_members')).toBe(2);
	});

	it('refuses a film related to itself', async () => {
		expect(
			await pgCode(
				db.insert(s.related).values({ filmId: 'Q1', relatedId: 'Q1', source: 'wikidata' })
			)
		).toBe(CHECK);
	});
});

describe('cascades', () => {
	it('deleting a user removes their library, watch events, sessions and accounts', async () => {
		await db.insert(s.user).values({ id: 'u2', name: 'V', email: 'u2@example.invalid' });
		await db.insert(s.library).values({ userId: 'u2', filmId: 'Q1', favorite: true });
		await db.insert(s.watchEvents).values([
			{ userId: 'u2', filmId: 'Q1' },
			{ userId: 'u2', filmId: 'Q1', watchedOn: '2026-01-02' }
		]);
		await db.insert(s.session).values({
			id: 'se1',
			userId: 'u2',
			token: 't-u2',
			expiresAt: new Date(Date.now() + 1e6),
			updatedAt: new Date()
		});
		await db.insert(s.account).values({
			id: 'ac1',
			accountId: 'g1',
			providerId: 'google',
			userId: 'u2',
			updatedAt: new Date()
		});
		expect(await count('watch_events', sql`user_id = 'u2'`)).toBe(2); // rewatches are separate rows

		await db.delete(s.user).where(sql`id = 'u2'`);
		for (const t of ['library', 'watch_events', 'session', 'account'])
			expect(await count(t, sql`user_id = 'u2'`)).toBe(0);
		expect(await count('library', sql`user_id = 'u1'`)).toBe(2); // other users untouched
	});

	it('deleting a film removes its credits, art, trailers, library rows and relations', async () => {
		await db.insert(s.films).values([film('Q10'), film('Q11')]);
		await db.insert(s.people).values({ id: 'P1', name: 'Director' });
		await db.insert(s.credits).values({ filmId: 'Q10', personId: 'P1', role: 'director' });
		await db
			.insert(s.images)
			.values({ filmId: 'Q10', kind: 'poster', blobKey: 'k', provider: 'trakt' });
		await db.insert(s.trailers).values({ filmId: 'Q10', videoId: 'v1', origin: 'trakt' });
		await db.insert(s.library).values({ userId: 'u1', filmId: 'Q10' });
		await db.insert(s.related).values({ filmId: 'Q11', relatedId: 'Q10', source: 'trakt' });

		await db.delete(s.films).where(sql`id = 'Q10'`);
		for (const t of ['credits', 'images', 'trailers', 'library', 'related']) {
			expect(await count(t, sql`film_id = 'Q10' or ${sql.identifier(t)}.film_id = 'Q10'`)).toBe(0);
		}
		expect(await count('related')).toBe(0); // the reverse direction (related_id = Q10) went too
		expect(await count('people', sql`id = 'P1'`)).toBe(1); // people survive
	});

	it('allows one poster per film and provider, but a second provider is fine', async () => {
		await db
			.insert(s.images)
			.values({ filmId: 'Q1', kind: 'poster', blobKey: 'a', provider: 'trakt' });
		expect(
			await pgCode(
				db
					.insert(s.images)
					.values({ filmId: 'Q1', kind: 'poster', blobKey: 'b', provider: 'trakt' })
			)
		).toBe(UNIQUE);
		await db
			.insert(s.images)
			.values({ filmId: 'Q1', kind: 'poster', blobKey: 'c', provider: 'commons' });
		expect(await count('images', sql`film_id = 'Q1'`)).toBe(2);
	});
});

describe('search (pg_trgm + unaccent)', () => {
	const norm = (t: string) => sql`lower(unaccent(${t}))`;

	beforeAll(async () => {
		const rows = [
			['Q100', 'Himala', 1982],
			['Q101', 'Isang Himala', 2024],
			['Q102', 'Amélie', 2001],
			['Q103', 'Heneral Luna', 2015],
			['Q104', 'Kita Kita', 2017]
		] as const;
		for (const [id, title, year] of rows) {
			await db.insert(s.films).values({
				id,
				titleOriginal: title,
				year,
				searchText: sql`${norm(title)}`
			});
		}
	});

	const find = async (q: string) => {
		const r = await db.execute<{ id: string }>(
			sql`select id from films where search_text % ${norm(q)} order by similarity(search_text, ${norm(q)}) desc, year`
		);
		return r.rows.map((x) => x.id);
	};

	it('puts the exact title first and still returns the lookalike', async () => {
		expect(await find('Himala')).toEqual(['Q100', 'Q101']);
	});
	it('tolerates a typo', async () => {
		expect((await find('Himla'))[0]).toBe('Q100');
	});
	it('ignores accents in either direction', async () => {
		expect(await find('amelie')).toEqual(['Q102']);
		expect(await find('Amélie')).toEqual(['Q102']);
	});
	it('returns nothing for an unrelated query', async () => {
		expect(await find('zzzzzz qqqq')).toEqual([]);
	});
});
