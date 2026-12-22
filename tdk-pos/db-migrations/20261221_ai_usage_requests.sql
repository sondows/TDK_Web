-- Additive request/usage ledger. created_at is explicitly written in UTC.
CREATE TABLE IF NOT EXISTS ai_usage_requests (
  request_id varchar(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  idempotency_hash char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  subject_hash char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  fingerprint char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  model_id varchar(160) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  purpose varchar(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  price_version bigint unsigned NOT NULL,
  state enum('DISPATCHING','SUCCEEDED','FAILED','UNKNOWN') NOT NULL,
  input_tokens int unsigned DEFAULT NULL,
  cached_input_tokens int unsigned DEFAULT NULL,
  output_tokens int unsigned DEFAULT NULL,
  reasoning_tokens int unsigned DEFAULT NULL,
  usage_confirmed tinyint NOT NULL DEFAULT 0,
  created_at datetime(6) NOT NULL,
  completed_at datetime(6) DEFAULT NULL,
  PRIMARY KEY (request_id),
  UNIQUE KEY uq_ai_usage_idempotency (idempotency_hash),
  KEY idx_ai_usage_period_price (created_at, model_id, price_version),
  CONSTRAINT ck_ai_usage_confirmed CHECK (usage_confirmed IN (0,1)),
  CONSTRAINT ck_ai_usage_tokens CHECK ((usage_confirmed = 0 AND input_tokens IS NULL AND cached_input_tokens IS NULL AND output_tokens IS NULL AND reasoning_tokens IS NULL) OR (usage_confirmed = 1 AND input_tokens IS NOT NULL AND cached_input_tokens IS NOT NULL AND output_tokens IS NOT NULL AND cached_input_tokens <= input_tokens AND (reasoning_tokens IS NULL OR reasoning_tokens <= output_tokens)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
