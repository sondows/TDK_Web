-- Additive scope boundary. Apply to TEST first; back up before production use.
-- Existing rows become STORE_INFO. Role migration is a separate pending step.
ALTER TABLE ai_knowledge_entries
  ADD COLUMN IF NOT EXISTS purpose enum('STORE_INFO','CUSTOMER_ROLE','STAFF_ROLE') NOT NULL DEFAULT 'STORE_INFO' AFTER kind;
