-- K7 · immutable releases of the manual.
--
-- Every publish copies the content tables into its own schema
-- (brandywine_release_<id>); public reads switch to it per request with a
-- transaction-local search_path. Accounts, sessions, teams, permissions and
-- the access fields of brand_settings stay in `public` and remain live.
-- A rollback is a new row pointing at an earlier schema; schemas are never
-- changed after publishing and never dropped by the app.
--
-- Until the first publish nothing changes: without a row here every request
-- keeps reading `public` exactly as before.
CREATE TABLE IF NOT EXISTS "releases" (
	"id" serial PRIMARY KEY NOT NULL,
	"schema_name" text NOT NULL,
	"kind" text DEFAULT 'publish' NOT NULL,
	"source_release_id" integer REFERENCES "releases"("id"),
	"note" text,
	"summary" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"published_by" text REFERENCES "users"("id") ON DELETE SET NULL,
	"published_by_name" text,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "releases_kind_check" CHECK ("kind" IN ('publish', 'rollback')),
	CONSTRAINT "releases_schema_name_check" CHECK ("schema_name" ~ '^brandywine_release_[0-9]+$')
);
CREATE INDEX IF NOT EXISTS "idx_releases_schema_name" ON "releases" ("schema_name");

-- Attached to every table of a release schema: published rows cannot change.
CREATE OR REPLACE FUNCTION "brandywine_release_immutable"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
	RAISE EXCEPTION 'Release %.% is published and cannot be modified', TG_TABLE_SCHEMA, TG_TABLE_NAME
		USING ERRCODE = 'read_only_sql_transaction';
END;
$$;
