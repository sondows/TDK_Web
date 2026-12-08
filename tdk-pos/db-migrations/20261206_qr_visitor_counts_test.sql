-- TEST database only. Verify connection identity before running.
-- Existing rows remain NULL (unknown/unsubmitted). No existing count is rewritten.
ALTER TABLE TDK_POS_TEST.qr_orders
  ADD COLUMN IF NOT EXISTS visitor_adult_count INT UNSIGNED NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS visitor_child_count INT UNSIGNED NULL DEFAULT NULL,
  ADD CONSTRAINT IF NOT EXISTS chk_qr_visitor_counts_pair CHECK (
    (visitor_adult_count IS NULL AND visitor_child_count IS NULL) OR
    (visitor_adult_count IS NOT NULL AND visitor_child_count IS NOT NULL)
  );

ALTER TABLE TDK_POS_TEST.table_sessions
  ADD COLUMN IF NOT EXISTS people_count_source ENUM('UNSET','STAFF','QR') NULL DEFAULT NULL;
