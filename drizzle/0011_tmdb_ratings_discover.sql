CREATE TABLE "discover_list" (
	"list" text NOT NULL,
	"film_id" text NOT NULL,
	"rank" integer NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "discover_list_list_film_id_pk" PRIMARY KEY("list","film_id")
);
--> statement-breakpoint
ALTER TABLE "film_tmdb" ADD COLUMN "vote_average" real;--> statement-breakpoint
ALTER TABLE "film_tmdb" ADD COLUMN "vote_count" integer;--> statement-breakpoint
ALTER TABLE "film_tmdb" ADD COLUMN "popularity" real;--> statement-breakpoint
ALTER TABLE "film_tmdb" ADD COLUMN "certification" text;--> statement-breakpoint
ALTER TABLE "film_tmdb" ADD COLUMN "status" text;--> statement-breakpoint
ALTER TABLE "discover_list" ADD CONSTRAINT "discover_list_film_id_films_id_fk" FOREIGN KEY ("film_id") REFERENCES "public"."films"("id") ON DELETE cascade ON UPDATE no action;