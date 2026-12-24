CREATE TABLE "film_evidence" (
	"film_id" text PRIMARY KEY NOT NULL,
	"awards" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"nominations" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"distributors" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"producers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"ratings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"adult_classes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "film_evidence" ADD CONSTRAINT "film_evidence_film_id_films_id_fk" FOREIGN KEY ("film_id") REFERENCES "public"."films"("id") ON DELETE cascade ON UPDATE no action;