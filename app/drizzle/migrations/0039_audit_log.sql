-- Activity log for administrators: who changed what, when, and through the
-- admin, an AI token or a sign-in. The actor is copied so entries outlive a
-- deleted account. Old entries are removed after AUDIT_RETENTION_DAYS.
CREATE TABLE IF NOT EXISTS "audit_log" (
	"id" text PRIMARY KEY NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_id" text,
	"actor_name" text,
	"actor_email" text,
	"actor_role" text,
	"via" text NOT NULL,
	"token_name" text,
	"action" text NOT NULL,
	"entity_type" text,
	"entity_id" text,
	"entity_label" text,
	"changes" jsonb,
	"meta" jsonb,
	"ip" text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_audit_log_at" ON "audit_log" ("at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_audit_log_actor" ON "audit_log" ("actor_id", "at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_audit_log_entity" ON "audit_log" ("entity_type", "entity_id");
