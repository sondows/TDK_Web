-- TEST ONLY, fresh install only. Stop if any table already exists; see companion guide.
-- DDL implicitly commits; do not assume rollback. Never run against production.
USE `TDK_POS_TEST`;
CREATE TABLE ai_models (
  model_id VARCHAR(160) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  display_name VARCHAR(160) NOT NULL,
  notes TEXT NULL,
  text_verified TINYINT NOT NULL DEFAULT 0,
  text_source VARCHAR(500) NULL,
  text_verified_at DATETIME NULL,
  shutdown_at DATETIME NULL,
  enabled TINYINT NOT NULL DEFAULT 0,
  order_enabled TINYINT NOT NULL DEFAULT 0,
  translation_enabled TINYINT NOT NULL DEFAULT 0,
  current_price_version BIGINT UNSIGNED NULL,
  price_review_required TINYINT NOT NULL DEFAULT 0,
  revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
  created_by_staff_id BIGINT UNSIGNED NOT NULL,
  updated_by_staff_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX ai_models_enabled_purpose (enabled, order_enabled, translation_enabled),
  CONSTRAINT ai_models_flags CHECK (enabled IN (0,1) AND order_enabled IN (0,1) AND translation_enabled IN (0,1) AND text_verified IN (0,1) AND price_review_required IN (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE ai_model_prices (
  price_version BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  model_id VARCHAR(160) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  input_usd DECIMAL(20, 9) NULL,
  cached_input_usd DECIMAL(20, 9) NULL,
  cache_status ENUM('PRICED','UNSUPPORTED','UNKNOWN') NOT NULL,
  output_usd DECIMAL(20, 9) NULL,
  currency CHAR(3) NOT NULL DEFAULT 'USD',
  unit_tokens INT UNSIGNED NOT NULL DEFAULT 1000000,
  service_tier VARCHAR(32) NOT NULL,
  conditions_text TEXT NOT NULL,
  bounded_rates_verified TINYINT NOT NULL DEFAULT 0,
  source_url VARCHAR(500) NOT NULL,
  verified_at DATETIME NULL,
  effective_from DATETIME NOT NULL,
  effective_until DATETIME NULL,
  approval_status ENUM('DRAFT','APPROVED','RETIRED') NOT NULL DEFAULT 'DRAFT',
  approved_by_staff_id BIGINT UNSIGNED NULL,
  approved_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX ai_model_prices_model (model_id, effective_from),
  UNIQUE KEY ai_model_prices_model_version (model_id, price_version),
  CONSTRAINT ai_model_prices_model_fk FOREIGN KEY (model_id) REFERENCES ai_models(model_id),
  CONSTRAINT ai_price_nonnegative CHECK ((input_usd IS NULL OR input_usd >= 0) AND (cached_input_usd IS NULL OR cached_input_usd >= 0) AND (output_usd IS NULL OR output_usd >= 0)),
  CONSTRAINT ai_price_unit CHECK (currency = 'USD' AND unit_tokens = 1000000),
  CONSTRAINT ai_price_cache CHECK ((cache_status = 'PRICED' AND cached_input_usd IS NOT NULL) OR (cache_status IN ('UNKNOWN', 'UNSUPPORTED') AND cached_input_usd IS NULL)),
  CONSTRAINT ai_price_period CHECK (effective_until IS NULL OR effective_until > effective_from),
  CONSTRAINT ai_price_approval CHECK (approval_status = 'DRAFT' OR (approved_by_staff_id IS NOT NULL AND approved_at IS NOT NULL AND verified_at IS NOT NULL AND input_usd IS NOT NULL AND output_usd IS NOT NULL AND cache_status <> 'UNKNOWN'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE ai_models ADD CONSTRAINT ai_models_current_price_fk
  FOREIGN KEY (model_id, current_price_version) REFERENCES ai_model_prices(model_id, price_version);

-- Key generation is associated with every discovery snapshot. A probe transaction
-- must recheck the existing key-generation row before publishing the snapshot.
CREATE TABLE ai_model_discovery_snapshots (
  key_generation BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  checked_at DATETIME NOT NULL,
  status ENUM('OK', 'FAILED') NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE ai_model_discoveries (
  key_generation BIGINT UNSIGNED NOT NULL,
  model_id VARCHAR(160) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_epoch BIGINT UNSIGNED NULL,
  owned_by VARCHAR(160) NULL,
  checked_at DATETIME NOT NULL,
  PRIMARY KEY (key_generation, model_id),
  CONSTRAINT ai_model_discoveries_snapshot_fk FOREIGN KEY (key_generation) REFERENCES ai_model_discovery_snapshots(key_generation)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Optional caps must be configured by an administrator; NULL never means free.
CREATE TABLE ai_model_safety_policy (
  policy_id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  max_input_usd DECIMAL(20, 9) NULL,
  max_output_usd DECIMAL(20, 9) NULL,
  revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
  updated_by_staff_id BIGINT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT ai_policy_caps CHECK ((max_input_usd IS NULL OR max_input_usd >= 0) AND (max_output_usd IS NULL OR max_output_usd >= 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
