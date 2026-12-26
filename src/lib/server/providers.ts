// The one switch for TMDB. Off (the default) means every TMDB-derived image, text and edge is invisible to pages and to the
// AI companion, as if it had never been fetched; the rows stay in the database. hooks.server.ts sets it once at startup
// from TMDB_ENABLED. docs/PROVIDERS.md records the unresolved licensing risk behind keeping it switchable.
import type { SQL } from 'drizzle-orm';

let tmdb = false;
export const configureProviders = (o: { tmdb: boolean }) => {
	tmdb = o.tmdb;
};
export const tmdbEnabled = () => tmdb;

/** A SQL fragment decided when the query is built, not when this module loads (module-level constants would freeze the flag). */
export const whenTmdb = (on: () => SQL, off: () => SQL): SQL =>
	({ getSQL: () => (tmdb ? on() : off()) }) as unknown as SQL;
