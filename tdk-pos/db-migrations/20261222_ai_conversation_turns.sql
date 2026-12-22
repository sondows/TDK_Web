CREATE TABLE IF NOT EXISTS ai_conversation_turns (
  request_id varchar(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  conversation_id varchar(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  owner_type enum('TABLE','EXTERNAL','STAFF') NOT NULL,
  owner_id bigint unsigned NOT NULL,
  question text NOT NULL,
  answer mediumtext NOT NULL,
  created_at datetime(6) NOT NULL,
  PRIMARY KEY (request_id),
  KEY idx_ai_turn_owner_conversation (owner_type, owner_id, conversation_id, created_at, request_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
