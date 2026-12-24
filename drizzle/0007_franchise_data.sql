CREATE TABLE "franchise_continuities" (
	"franchise_slug" text NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"explanation" text NOT NULL,
	"source" text,
	"canon" boolean DEFAULT true NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "franchise_continuities_franchise_slug_key_pk" PRIMARY KEY("franchise_slug","key")
);
--> statement-breakpoint
CREATE TABLE "franchise_entries" (
	"franchise_slug" text NOT NULL,
	"position" integer NOT NULL,
	"title" text NOT NULL,
	"year" integer,
	"type" text NOT NULL,
	"qid" text,
	"film_id" text,
	"release_date" date,
	"grp" text,
	"continuity" text,
	"release_order" integer,
	"story_order" integer,
	"release_source" text,
	"story_source" text,
	"confidence" text NOT NULL,
	"note" text,
	"verified_on" date,
	CONSTRAINT "franchise_entries_franchise_slug_position_pk" PRIMARY KEY("franchise_slug","position"),
	CONSTRAINT "franchise_story_has_source" CHECK ("franchise_entries"."story_order" IS NULL OR "franchise_entries"."story_source" IS NOT NULL),
	CONSTRAINT "franchise_confidence_known" CHECK ("franchise_entries"."confidence" IN ('official', 'reviewed', 'uncertain'))
);
--> statement-breakpoint
CREATE TABLE "franchise_groups" (
	"franchise_slug" text NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"parent" text,
	"source" text,
	"position" integer NOT NULL,
	CONSTRAINT "franchise_groups_franchise_slug_key_pk" PRIMARY KEY("franchise_slug","key")
);
--> statement-breakpoint
CREATE TABLE "franchise_links" (
	"parent_slug" text NOT NULL,
	"child_slug" text NOT NULL,
	"note" text,
	CONSTRAINT "franchise_links_parent_slug_child_slug_pk" PRIMARY KEY("parent_slug","child_slug")
);
--> statement-breakpoint
CREATE TABLE "franchise_sources" (
	"franchise_slug" text NOT NULL,
	"id" text NOT NULL,
	"url" text NOT NULL,
	"publisher" text NOT NULL,
	"title" text NOT NULL,
	"accessed" date NOT NULL,
	CONSTRAINT "franchise_sources_franchise_slug_id_pk" PRIMARY KEY("franchise_slug","id")
);
--> statement-breakpoint
CREATE TABLE "franchises" (
	"slug" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"wikidata" text,
	"description" text NOT NULL,
	"order_note" text,
	"verified_on" date,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "franchise_continuities" ADD CONSTRAINT "franchise_continuities_franchise_slug_franchises_slug_fk" FOREIGN KEY ("franchise_slug") REFERENCES "public"."franchises"("slug") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "franchise_entries" ADD CONSTRAINT "franchise_entries_franchise_slug_franchises_slug_fk" FOREIGN KEY ("franchise_slug") REFERENCES "public"."franchises"("slug") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "franchise_entries" ADD CONSTRAINT "franchise_entries_film_id_films_id_fk" FOREIGN KEY ("film_id") REFERENCES "public"."films"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "franchise_groups" ADD CONSTRAINT "franchise_groups_franchise_slug_franchises_slug_fk" FOREIGN KEY ("franchise_slug") REFERENCES "public"."franchises"("slug") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "franchise_links" ADD CONSTRAINT "franchise_links_parent_slug_franchises_slug_fk" FOREIGN KEY ("parent_slug") REFERENCES "public"."franchises"("slug") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "franchise_links" ADD CONSTRAINT "franchise_links_child_slug_franchises_slug_fk" FOREIGN KEY ("child_slug") REFERENCES "public"."franchises"("slug") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "franchise_sources" ADD CONSTRAINT "franchise_sources_franchise_slug_franchises_slug_fk" FOREIGN KEY ("franchise_slug") REFERENCES "public"."franchises"("slug") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "franchise_entries_film_idx" ON "franchise_entries" USING btree ("film_id");