-- Existing rows have no reliable provider provenance. Keep them unchanged.
ALTER TABLE ai_usage_requests
  ADD COLUMN IF NOT EXISTS provider_kind enum('REAL','MOCK') DEFAULT NULL;
