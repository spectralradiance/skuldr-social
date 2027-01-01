ALTER TABLE "feeds" ADD COLUMN "handle" text;--> statement-breakpoint
ALTER TABLE "feeds" ADD COLUMN "avatar" text;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "link" jsonb;--> statement-breakpoint
-- Refetch Bluesky accounts so the people here get their photos, and recent posts their link cards.
UPDATE "feeds" SET "last_fetched_at" = NULL WHERE "kind" = 'bsky_author';
