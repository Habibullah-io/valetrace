-- Phase 1 capture fields. Pipeline stage stays in `stage` (existing values).
-- Money columns elsewhere remain whole USD; this migration does not touch them.
ALTER TABLE leads ADD COLUMN phone TEXT;
ALTER TABLE leads ADD COLUMN build_type TEXT;
ALTER TABLE leads ADD COLUMN budget_range TEXT;
ALTER TABLE leads ADD COLUMN message TEXT;
ALTER TABLE leads ADD COLUMN idem_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS leads_idem ON leads(idem_key) WHERE idem_key IS NOT NULL;
