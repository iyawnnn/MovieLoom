CREATE TABLE "collection_members" (
	"collection_id" integer NOT NULL,
	"tmdb_id" integer NOT NULL,
	"title" text NOT NULL,
	"release_date" date,
	"votes" integer DEFAULT 0 NOT NULL,
	"popularity" real DEFAULT 0 NOT NULL,
	CONSTRAINT "collection_members_collection_id_tmdb_id_pk" PRIMARY KEY("collection_id","tmdb_id")
);
--> statement-breakpoint
CREATE TABLE "collections" (
	"id" integer PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"overview" text,
	"poster_path" text,
	"backdrop_path" text,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "collection_members" ADD CONSTRAINT "collection_members_collection_id_collections_id_fk" FOREIGN KEY ("collection_id") REFERENCES "public"."collections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "collection_members_tmdb_idx" ON "collection_members" USING btree ("tmdb_id");