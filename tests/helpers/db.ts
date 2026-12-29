// A fresh, fully migrated in-memory Postgres (PGlite) per call. Stand-in for a Neon dev branch in unit tests.
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { fuzzystrmatch } from '@electric-sql/pglite/contrib/fuzzystrmatch';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import type { Db } from '../../src/lib/server/db/types';
import * as schema from '../../src/lib/server/db/schema';

export async function testDb(): Promise<{ db: Db; client: PGlite; close: () => Promise<void> }> {
	const client = new PGlite({ extensions: { pg_trgm, unaccent, fuzzystrmatch } });
	const db = drizzle(client, { schema });
	await migrate(db, { migrationsFolder: 'drizzle' });
	return { db, client, close: () => client.close() };
}
