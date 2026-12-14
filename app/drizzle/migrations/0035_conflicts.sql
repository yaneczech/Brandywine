-- K5 · optimistic concurrency for manual blocks (audit A04).
-- Every content change (config, anchor, enabled) must name the version it was
-- based on and increments it; a stale version is answered with 409 instead of
-- silently overwriting the other edit. Existing rows start at 1.
ALTER TABLE "manual_blocks" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;
