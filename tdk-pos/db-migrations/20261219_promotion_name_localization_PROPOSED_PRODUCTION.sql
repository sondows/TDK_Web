-- Proposal only. Apply to TDK_POS after separate approval, schema review and backup.
-- Translation metadata is independent of the rule revision and historical snapshots.
ALTER TABLE promotions
  ADD COLUMN IF NOT EXISTS name_translations_json LONGTEXT NULL CHECK (JSON_VALID(name_translations_json)),
  ADD COLUMN IF NOT EXISTS name_translations_revision INT UNSIGNED NOT NULL DEFAULT 0,
  ALGORITHM=INSTANT, LOCK=NONE;
