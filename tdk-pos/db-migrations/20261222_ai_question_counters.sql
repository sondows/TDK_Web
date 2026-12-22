CREATE TABLE IF NOT EXISTS ai_question_daily_counts (
  seoul_day date NOT NULL PRIMARY KEY,
  call_count int unsigned NOT NULL DEFAULT 0
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS ai_question_session_counts (
  session_id bigint unsigned NOT NULL PRIMARY KEY,
  call_count int unsigned NOT NULL DEFAULT 0
) ENGINE=InnoDB;
