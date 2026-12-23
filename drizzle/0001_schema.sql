CREATE TYPE "public"."channel_class" AS ENUM('official', 'unverified', 'not_official');--> statement-breakpoint
CREATE TYPE "public"."credit_role" AS ENUM('director', 'cast', 'writer', 'producer');--> statement-breakpoint
CREATE TYPE "public"."image_kind" AS ENUM('poster', 'backdrop');--> statement-breakpoint
CREATE TYPE "public"."image_provider" AS ENUM('trakt', 'commons', 'generated');--> statement-breakpoint
CREATE TYPE "public"."job_status" AS ENUM('running', 'succeeded', 'failed');--> statement-breakpoint
CREATE TYPE "public"."match_status" AS ENUM('verified', 'review', 'unmatched');--> statement-breakpoint
CREATE TYPE "public"."related_source" AS ENUM('trakt', 'wikidata');--> statement-breakpoint
CREATE TYPE "public"."review_decision" AS ENUM('pending', 'accepted', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."tier" AS ENUM('A', 'B', 'C');--> statement-breakpoint
CREATE TYPE "public"."trailer_origin" AS ENUM('trakt', 'wikidata', 'search');--> statement-breakpoint
CREATE TYPE "public"."trailer_status" AS ENUM('official', 'filmmaker', 'unverified');--> statement-breakpoint
CREATE TABLE "canon" (
	"film_id" text PRIMARY KEY NOT NULL,
	"reason" text NOT NULL,
	"source_url" text NOT NULL,
	"mature" boolean DEFAULT false NOT NULL,
	"added_by" text,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "channels" (
	"channel_id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"kind" text,
	"class" "channel_class" DEFAULT 'unverified' NOT NULL,
	"evidence" text
);
--> statement-breakpoint
CREATE TABLE "credits" (
	"film_id" text NOT NULL,
	"person_id" text NOT NULL,
	"role" "credit_role" NOT NULL,
	"billing" integer,
	CONSTRAINT "credits_film_id_person_id_role_pk" PRIMARY KEY("film_id","person_id","role")
);
--> statement-breakpoint
CREATE TABLE "films" (
	"id" text PRIMARY KEY NOT NULL,
	"imdb_id" text,
	"trakt_id" integer,
	"title_original" text NOT NULL,
	"title_en" text,
	"title_tl" text,
	"alt_titles" text[] DEFAULT '{}'::text[] NOT NULL,
	"search_text" text DEFAULT '' NOT NULL,
	"year" integer,
	"release_date" date,
	"runtime" integer,
	"countries" text[] DEFAULT '{}'::text[] NOT NULL,
	"languages" text[] DEFAULT '{}'::text[] NOT NULL,
	"genres" text[] DEFAULT '{}'::text[] NOT NULL,
	"synopsis" text,
	"tier" "tier" DEFAULT 'B' NOT NULL,
	"mature" boolean DEFAULT false NOT NULL,
	"match_status" "match_status" DEFAULT 'unmatched' NOT NULL,
	"src" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "images" (
	"id" serial PRIMARY KEY NOT NULL,
	"film_id" text NOT NULL,
	"kind" "image_kind" NOT NULL,
	"blob_key" text NOT NULL,
	"provider" "image_provider" NOT NULL,
	"attribution" jsonb,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "job_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"job" text NOT NULL,
	"cursor" jsonb,
	"status" "job_status" DEFAULT 'running' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"stats" jsonb
);
--> statement-breakpoint
CREATE TABLE "library" (
	"user_id" text NOT NULL,
	"film_id" text NOT NULL,
	"watchlist" boolean DEFAULT false NOT NULL,
	"favorite" boolean DEFAULT false NOT NULL,
	"rating" smallint,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "library_user_id_film_id_pk" PRIMARY KEY("user_id","film_id"),
	CONSTRAINT "library_rating_range" CHECK ("library"."rating" IS NULL OR "library"."rating" BETWEEN 1 AND 10)
);
--> statement-breakpoint
CREATE TABLE "match_review" (
	"id" serial PRIMARY KEY NOT NULL,
	"candidate" jsonb NOT NULL,
	"signals" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"film_id" text,
	"decision" "review_decision" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "people" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"search_text" text DEFAULT '' NOT NULL,
	"src" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "related" (
	"film_id" text NOT NULL,
	"related_id" text NOT NULL,
	"source" "related_source" NOT NULL,
	"score" real DEFAULT 0 NOT NULL,
	CONSTRAINT "related_film_id_related_id_source_pk" PRIMARY KEY("film_id","related_id","source"),
	CONSTRAINT "related_not_self" CHECK ("related"."film_id" <> "related"."related_id")
);
--> statement-breakpoint
CREATE TABLE "series" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "series_members" (
	"series_id" text NOT NULL,
	"film_id" text NOT NULL,
	"ordinal" integer,
	"verified" boolean DEFAULT false NOT NULL,
	"source_url" text,
	CONSTRAINT "series_members_series_id_film_id_pk" PRIMARY KEY("series_id","film_id"),
	CONSTRAINT "series_verified_has_source" CHECK (NOT "series_members"."verified" OR ("series_members"."ordinal" IS NOT NULL AND "series_members"."source_url" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "trailers" (
	"film_id" text NOT NULL,
	"video_id" text NOT NULL,
	"channel_id" text,
	"status" "trailer_status" DEFAULT 'unverified' NOT NULL,
	"validated_at" timestamp with time zone,
	"origin" "trailer_origin" NOT NULL,
	CONSTRAINT "trailers_film_id_video_id_pk" PRIMARY KEY("film_id","video_id")
);
--> statement-breakpoint
CREATE TABLE "usage" (
	"scope" text NOT NULL,
	"day" date NOT NULL,
	"ai_turns" integer DEFAULT 0 NOT NULL,
	"ai_neurons" integer DEFAULT 0 NOT NULL,
	"yt_units" integer DEFAULT 0 NOT NULL,
	"yt_searches" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "usage_scope_day_pk" PRIMARY KEY("scope","day")
);
--> statement-breakpoint
CREATE TABLE "watch_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"film_id" text NOT NULL,
	"watched_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp,
	"refresh_token_expires_at" timestamp,
	"scope" text,
	"password" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "canon" ADD CONSTRAINT "canon_film_id_films_id_fk" FOREIGN KEY ("film_id") REFERENCES "public"."films"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credits" ADD CONSTRAINT "credits_film_id_films_id_fk" FOREIGN KEY ("film_id") REFERENCES "public"."films"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credits" ADD CONSTRAINT "credits_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "images" ADD CONSTRAINT "images_film_id_films_id_fk" FOREIGN KEY ("film_id") REFERENCES "public"."films"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "library" ADD CONSTRAINT "library_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "library" ADD CONSTRAINT "library_film_id_films_id_fk" FOREIGN KEY ("film_id") REFERENCES "public"."films"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_review" ADD CONSTRAINT "match_review_film_id_films_id_fk" FOREIGN KEY ("film_id") REFERENCES "public"."films"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "related" ADD CONSTRAINT "related_film_id_films_id_fk" FOREIGN KEY ("film_id") REFERENCES "public"."films"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "related" ADD CONSTRAINT "related_related_id_films_id_fk" FOREIGN KEY ("related_id") REFERENCES "public"."films"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "series_members" ADD CONSTRAINT "series_members_series_id_series_id_fk" FOREIGN KEY ("series_id") REFERENCES "public"."series"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "series_members" ADD CONSTRAINT "series_members_film_id_films_id_fk" FOREIGN KEY ("film_id") REFERENCES "public"."films"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trailers" ADD CONSTRAINT "trailers_film_id_films_id_fk" FOREIGN KEY ("film_id") REFERENCES "public"."films"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watch_events" ADD CONSTRAINT "watch_events_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watch_events" ADD CONSTRAINT "watch_events_film_id_films_id_fk" FOREIGN KEY ("film_id") REFERENCES "public"."films"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "credits_person_idx" ON "credits" USING btree ("person_id");--> statement-breakpoint
CREATE UNIQUE INDEX "films_imdb_id_uq" ON "films" USING btree ("imdb_id");--> statement-breakpoint
CREATE UNIQUE INDEX "films_trakt_id_uq" ON "films" USING btree ("trakt_id");--> statement-breakpoint
CREATE INDEX "films_search_trgm" ON "films" USING gin ("search_text" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "films_tier_year_idx" ON "films" USING btree ("tier","year");--> statement-breakpoint
CREATE UNIQUE INDEX "images_film_kind_provider_uq" ON "images" USING btree ("film_id","kind","provider");--> statement-breakpoint
CREATE INDEX "images_provider_idx" ON "images" USING btree ("provider");--> statement-breakpoint
CREATE INDEX "job_runs_job_started_idx" ON "job_runs" USING btree ("job","started_at");--> statement-breakpoint
CREATE INDEX "library_film_idx" ON "library" USING btree ("film_id");--> statement-breakpoint
CREATE INDEX "people_search_trgm" ON "people" USING gin ("search_text" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "watch_events_user_idx" ON "watch_events" USING btree ("user_id","film_id");--> statement-breakpoint
CREATE INDEX "account_userId_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "session_userId_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");