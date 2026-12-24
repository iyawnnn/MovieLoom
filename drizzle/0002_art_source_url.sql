ALTER TABLE "images" ALTER COLUMN "blob_key" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "images" ADD COLUMN "source_url" text;--> statement-breakpoint
UPDATE "images" SET "source_url" = "attribution"->>'sourceUrl' WHERE "source_url" IS NULL AND "attribution"->>'sourceUrl' IS NOT NULL;--> statement-breakpoint
ALTER TABLE "images" ADD CONSTRAINT "images_source_url_host_chk" CHECK ("source_url" IS NULL OR "source_url" ~ '^https://(media|walter-r2)\.trakt\.tv/[A-Za-z0-9/._-]+$');
