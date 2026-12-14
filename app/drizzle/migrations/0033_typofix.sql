-- Typofix settings per manual language: { "<lang>": { mode, variant, disabledRules, exceptions } }
ALTER TABLE "brand_settings" ADD COLUMN IF NOT EXISTS "typofix" jsonb DEFAULT '{}'::jsonb NOT NULL;
