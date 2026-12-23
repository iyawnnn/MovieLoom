import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import type * as schema from './schema';

/**
 * The query surface shared by production (neon-http) and tests (PGlite). Code that takes a `Db` must not call
 * `db.transaction`: the HTTP driver has no interactive transactions. Use single statements (upserts, CTEs) instead.
 */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
