CREATE TABLE "content_filters" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_did" text NOT NULL,
	"field" text DEFAULT 'any' NOT NULL,
	"op" text DEFAULT 'not_contains' NOT NULL,
	"value" text NOT NULL,
	"case_sensitive" boolean DEFAULT false NOT NULL,
	"scope_tag" text,
	"scope_subscription_id" integer,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "categories" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "content_filters" ADD CONSTRAINT "content_filters_user_did_users_did_fk" FOREIGN KEY ("user_did") REFERENCES "public"."users"("did") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_filters" ADD CONSTRAINT "content_filters_scope_subscription_id_subscriptions_id_fk" FOREIGN KEY ("scope_subscription_id") REFERENCES "public"."subscriptions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "content_filters_user" ON "content_filters" USING btree ("user_did");--> statement-breakpoint
-- Muted words become "any field does not contain" filters.
INSERT INTO "content_filters" ("user_did", "field", "op", "value", "case_sensitive")
SELECT u.did, 'any', 'not_contains', w.word, false
FROM "users" u, jsonb_array_elements_text(COALESCE(u.settings->'muteWords', '[]'::jsonb)) AS w(word);--> statement-breakpoint
UPDATE "users" SET "settings" = "settings" - 'muteWords';--> statement-breakpoint
-- Force a full refetch so existing items pick up categories.
UPDATE "feeds" SET "etag" = NULL, "last_modified" = NULL, "last_fetched_at" = NULL;
