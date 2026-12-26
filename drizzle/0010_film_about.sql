-- Everything we can read about a film, one row per source: its Wikipedia lead, and TMDB's overview, tagline, genres and
-- keywords (never an adult-flagged record, whose text can be explicit). The AI retrieval searches this instead of film_text, so a topic, exclusion or genre can be checked against
-- either. UNION ALL (not a join) lets Postgres push `film_id = films.id` into both branches. Code reads it only while
-- TMDB_ENABLED is true (src/lib/server/ai/about.ts); with it off, retrieval reads film_text exactly as before.
CREATE VIEW "film_about" AS
	SELECT "film_id", "lead" FROM "film_text"
	UNION ALL
	SELECT "film_id", concat_ws(' ', "overview", "tagline", 'Genres: ' || array_to_string("genres", ', ') || '.', 'Keywords: ' || array_to_string("keywords", ', ') || '.') AS "lead" FROM "film_tmdb" WHERE NOT "adult";
