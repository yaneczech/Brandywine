-- Share links for the `token` manual access mode (Milestone A).
-- Tokens are stored as SHA-256 hashes; existing plain tokens are hashed in place.
ALTER TABLE "share_links" RENAME COLUMN "token" TO "token_hash";--> statement-breakpoint
UPDATE "share_links" SET "token_hash" = encode(sha256(convert_to("token_hash", 'UTF8')), 'hex');--> statement-breakpoint
ALTER TABLE "share_links" RENAME CONSTRAINT "share_links_token_unique" TO "share_links_token_hash_unique";--> statement-breakpoint
ALTER TABLE "share_links" ADD COLUMN IF NOT EXISTS "scope" text DEFAULT 'manual' NOT NULL;--> statement-breakpoint
-- Rows from before this migration were never manual links: keep them from opening the manual
UPDATE "share_links" SET "scope" = 'asset';--> statement-breakpoint
ALTER TABLE "share_links" ADD COLUMN IF NOT EXISTS "label" text;--> statement-breakpoint
ALTER TABLE "share_links" ADD COLUMN IF NOT EXISTS "revoked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "share_links" ADD COLUMN IF NOT EXISTS "last_used_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "share_links" ADD COLUMN IF NOT EXISTS "use_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "share_links" ADD COLUMN IF NOT EXISTS "created_by" text;--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_share_links_scope_created" ON "share_links" ("scope", "created_at");
