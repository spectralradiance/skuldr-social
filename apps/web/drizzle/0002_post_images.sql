ALTER TABLE "items" ADD COLUMN "images" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
-- Refetch Bluesky accounts so recent posts pick up their pictures.
UPDATE "feeds" SET "last_fetched_at" = NULL WHERE "kind" = 'bsky_author';
