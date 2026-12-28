CREATE TYPE "public"."media_kind" AS ENUM('film', 'show');--> statement-breakpoint
ALTER TYPE "public"."trailer_origin" ADD VALUE 'tmdb';--> statement-breakpoint
CREATE TABLE "show_details" (
	"film_id" text PRIMARY KEY NOT NULL,
	"seasons" integer DEFAULT 0 NOT NULL,
	"episodes" integer DEFAULT 0 NOT NULL,
	"last_air_date" date,
	"mini" boolean DEFAULT false NOT NULL,
	"ended" boolean DEFAULT false NOT NULL,
	"networks" text[] DEFAULT '{}'::text[] NOT NULL,
	"creators" text[] DEFAULT '{}'::text[] NOT NULL
);
--> statement-breakpoint
CREATE TABLE "show_seasons" (
	"film_id" text NOT NULL,
	"number" integer NOT NULL,
	"name" text,
	"air_date" date,
	"episode_count" integer DEFAULT 0 NOT NULL,
	"poster_path" text,
	"episodes" jsonb,
	CONSTRAINT "show_seasons_film_id_number_pk" PRIMARY KEY("film_id","number")
);
--> statement-breakpoint
ALTER TABLE "films" ADD COLUMN "kind" "media_kind" DEFAULT 'film' NOT NULL;--> statement-breakpoint
ALTER TABLE "films" ADD COLUMN "tmdb_tv_id" integer;--> statement-breakpoint
ALTER TABLE "franchise_entries" ADD COLUMN "seasons" integer[];--> statement-breakpoint
ALTER TABLE "library" ADD COLUMN "watching" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "show_details" ADD CONSTRAINT "show_details_film_id_films_id_fk" FOREIGN KEY ("film_id") REFERENCES "public"."films"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "show_seasons" ADD CONSTRAINT "show_seasons_film_id_films_id_fk" FOREIGN KEY ("film_id") REFERENCES "public"."films"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "films_tmdb_tv_id_uq" ON "films" USING btree ("tmdb_tv_id");--> statement-breakpoint
CREATE INDEX "films_kind_tier_idx" ON "films" USING btree ("kind","tier");--> statement-breakpoint
ALTER TABLE "films" ADD CONSTRAINT "films_tmdb_id_matches_kind" CHECK ("films"."kind" = 'film' or "films"."tmdb_id" is null);