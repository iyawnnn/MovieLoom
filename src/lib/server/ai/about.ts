// What the companion may read about a film. Off: the Wikipedia lead only (film_text), exactly as before TMDB. On: the view
// film_about, which adds TMDB's overview, tagline, genres and keywords as extra rows with the same two columns, so every
// "lead ~* pattern" check in retrieve.ts sees both without knowing which source a word came from.
import { sql, type SQL } from 'drizzle-orm';
import { filmAbout, filmText } from '../db/schema';
import { tmdbEnabled, whenTmdb } from '../providers';

/** FROM source with columns film_id and lead. */
export const aboutFrom = (): SQL =>
	whenTmdb(
		() => sql`film_about`,
		() => sql`film_text`
	);
/** The same, as a drizzle table for the query builder. */
export const aboutTable = () => (tmdbEnabled() ? filmAbout : filmText) as typeof filmText;
/** True when one of TMDB's genre names or keywords contains the stem; false while TMDB is off or the film has no record. */
export const tmdbHas = (col: 'genres' | 'keywords', stem: string): SQL =>
	whenTmdb(
		() =>
			sql`exists (select 1 from film_tmdb t, unnest(${sql.raw(`t.${col}`)}) as x where t.film_id = films.id and x ilike ${'%' + stem.replace(/[%_\\]/g, '') + '%'})`,
		() => sql`false`
	);
