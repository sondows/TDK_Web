CREATE TABLE IF NOT EXISTS ai_access_question_counts (
  access_type enum('TABLE','EXTERNAL','STAFF') NOT NULL,
  subject_id bigint unsigned NOT NULL,
  period_key char(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  call_count int unsigned NOT NULL DEFAULT 0,
  PRIMARY KEY (access_type, subject_id, period_key)
) ENGINE=InnoDB;

ALTER TABLE ai_usage_requests ADD COLUMN IF NOT EXISTS access_type enum('TABLE','EXTERNAL','STAFF','ADMIN') DEFAULT NULL;
