CREATE TABLE "film_text" (
	"film_id" text PRIMARY KEY NOT NULL,
	"lead" text NOT NULL,
	"source" text DEFAULT 'wikipedia' NOT NULL,
	"lang" text DEFAULT 'en' NOT NULL,
	"page_title" text NOT NULL,
	"page_url" text NOT NULL,
	"license" text DEFAULT 'CC BY-SA 4.0' NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "films" ADD COLUMN "title_keys" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "film_text" ADD CONSTRAINT "film_text_film_id_films_id_fk" FOREIGN KEY ("film_id") REFERENCES "public"."films"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "films_title_keys_gin" ON "films" USING gin ("title_keys");
--> statement-breakpoint
CREATE OR REPLACE FUNCTION ml_norm(t text) RETURNS text LANGUAGE sql STABLE AS $$
	SELECT btrim(regexp_replace(lower(unaccent(coalesce(t, ''))), '[^[:alnum:]]+', ' ', 'g'))
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION films_title_keys_trg() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	NEW.title_keys := ARRAY(
		SELECT DISTINCT k FROM (
			SELECT ml_norm(t) AS k FROM unnest(array_cat(ARRAY[NEW.title_original, NEW.title_en, NEW.title_tl], NEW.alt_titles)) AS t
			UNION
			SELECT regexp_replace(ml_norm(t), '^(the|a|an|ang|mga|ang mga) ', '') FROM unnest(array_cat(ARRAY[NEW.title_original, NEW.title_en, NEW.title_tl], NEW.alt_titles)) AS t
		) x WHERE k <> ''
	);
	RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER films_title_keys BEFORE INSERT OR UPDATE OF title_original, title_en, title_tl, alt_titles ON films
	FOR EACH ROW EXECUTE FUNCTION films_title_keys_trg();
--> statement-breakpoint
UPDATE films SET title_original = title_original;
--> statement-breakpoint
DO $$
BEGIN
	CREATE EXTENSION IF NOT EXISTS vector;
	CREATE TABLE IF NOT EXISTS film_embeddings (
		film_id text PRIMARY KEY REFERENCES films(id) ON DELETE CASCADE,
		model text NOT NULL,
		doc_hash text NOT NULL,
		embedding vector(1024) NOT NULL,
		created_at timestamptz NOT NULL DEFAULT now()
	);
EXCEPTION WHEN OTHERS THEN
	-- PGlite (unit tests) has no pgvector: a plain array keeps the table present; similarity search is only exercised on Neon.
	RAISE NOTICE 'pgvector unavailable: %', SQLERRM;
	CREATE TABLE IF NOT EXISTS film_embeddings (
		film_id text PRIMARY KEY REFERENCES films(id) ON DELETE CASCADE,
		model text NOT NULL,
		doc_hash text NOT NULL,
		embedding real[] NOT NULL,
		created_at timestamptz NOT NULL DEFAULT now()
	);
END
$$;
