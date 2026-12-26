ALTER TYPE "public"."image_provider" ADD VALUE 'tmdb' BEFORE 'trakt';--> statement-breakpoint
ALTER TYPE "public"."related_source" ADD VALUE 'tmdb';--> statement-breakpoint
CREATE TABLE "film_tmdb" (
	"film_id" text PRIMARY KEY NOT NULL,
	"tmdb_id" integer NOT NULL,
	"overview" text,
	"tagline" text,
	"genres" text[] DEFAULT '{}'::text[] NOT NULL,
	"keywords" text[] DEFAULT '{}'::text[] NOT NULL,
	"cast" text[] DEFAULT '{}'::text[] NOT NULL,
	"directors" text[] DEFAULT '{}'::text[] NOT NULL,
	"original_language" text,
	"adult" boolean DEFAULT false NOT NULL,
	"recommendations" integer[] DEFAULT '{}'::integer[] NOT NULL,
	"similar" integer[] DEFAULT '{}'::integer[] NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "films" ADD COLUMN "tmdb_id" integer;--> statement-breakpoint
ALTER TABLE "film_tmdb" ADD CONSTRAINT "film_tmdb_film_id_films_id_fk" FOREIGN KEY ("film_id") REFERENCES "public"."films"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "films_tmdb_id_uq" ON "films" USING btree ("tmdb_id");--> statement-breakpoint
ALTER TABLE "images" DROP CONSTRAINT "images_source_url_host_chk";--> statement-breakpoint
ALTER TABLE "images" ADD CONSTRAINT "images_source_url_host_chk" CHECK ("source_url" IS NULL OR "source_url" ~ '^https://((media|walter-r2)\.trakt\.tv|image\.tmdb\.org)/[A-Za-z0-9/._-]+$');
