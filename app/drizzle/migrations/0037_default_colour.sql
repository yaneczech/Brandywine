-- New installations start in the Brandywine raspberry wine instead of the
-- earlier brown. Only the column default changes: existing brands keep the
-- colour they have, as DESIGN.md asks ("never overwrite an existing
-- customer's palette when changing defaults").
ALTER TABLE "brand_settings" ALTER COLUMN "primary_color" SET DEFAULT '#92234A';
