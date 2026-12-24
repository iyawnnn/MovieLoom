ALTER TABLE "series_members" ADD COLUMN "story_ordinal" integer;--> statement-breakpoint
ALTER TABLE "series_members" ADD COLUMN "story_source_url" text;--> statement-breakpoint
ALTER TABLE "series_members" ADD CONSTRAINT "series_story_order_has_source" CHECK ("series_members"."story_ordinal" IS NULL OR "series_members"."story_source_url" IS NOT NULL);
