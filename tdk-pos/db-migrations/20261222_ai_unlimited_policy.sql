ALTER TABLE ai_assistant_policy
  ADD COLUMN IF NOT EXISTS table_unlimited tinyint unsigned NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS external_unlimited tinyint unsigned NOT NULL DEFAULT 1;
