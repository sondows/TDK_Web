-- TEST ONLY: upgrades the five empty tables from the original AI-2A-2 draft.
-- Before execution verify all five SHOW CREATE TABLE results match that draft,
-- all five row counts are zero, and none of the constraints below exist.
-- Stop on the first error; MariaDB DDL commits implicitly. See companion guide.
USE `TDK_POS_TEST`;

ALTER TABLE ai_models
  MODIFY text_verified_at DATETIME NULL,
  ADD INDEX ai_models_enabled_purpose (enabled, order_enabled, translation_enabled),
  ADD CONSTRAINT ai_models_flags CHECK (enabled IN (0,1) AND order_enabled IN (0,1) AND translation_enabled IN (0,1) AND text_verified IN (0,1) AND price_review_required IN (0,1));

ALTER TABLE ai_model_prices
  MODIFY input_usd DECIMAL(20,9) NULL,
  MODIFY output_usd DECIMAL(20,9) NULL,
  ADD currency CHAR(3) NOT NULL DEFAULT 'USD',
  ADD unit_tokens INT UNSIGNED NOT NULL DEFAULT 1000000,
  MODIFY verified_at DATETIME NULL,
  ADD approval_status ENUM('DRAFT','APPROVED','RETIRED') NOT NULL DEFAULT 'DRAFT',
  MODIFY approved_by_staff_id BIGINT UNSIGNED NULL,
  ADD approved_at DATETIME NULL,
  ADD UNIQUE KEY ai_model_prices_model_version (model_id, price_version),
  ADD CONSTRAINT ai_price_nonnegative CHECK ((input_usd IS NULL OR input_usd >= 0) AND (cached_input_usd IS NULL OR cached_input_usd >= 0) AND (output_usd IS NULL OR output_usd >= 0)),
  ADD CONSTRAINT ai_price_unit CHECK (currency = 'USD' AND unit_tokens = 1000000),
  ADD CONSTRAINT ai_price_cache CHECK ((cache_status = 'PRICED' AND cached_input_usd IS NOT NULL) OR (cache_status IN ('UNKNOWN', 'UNSUPPORTED') AND cached_input_usd IS NULL)),
  ADD CONSTRAINT ai_price_period CHECK (effective_until IS NULL OR effective_until > effective_from),
  ADD CONSTRAINT ai_price_approval CHECK (approval_status = 'DRAFT' OR (approved_by_staff_id IS NOT NULL AND approved_at IS NOT NULL AND verified_at IS NOT NULL AND input_usd IS NOT NULL AND output_usd IS NOT NULL AND cache_status <> 'UNKNOWN'));

ALTER TABLE ai_models ADD CONSTRAINT ai_models_current_price_fk
  FOREIGN KEY (model_id, current_price_version) REFERENCES ai_model_prices(model_id, price_version);

ALTER TABLE ai_model_discoveries ADD CONSTRAINT ai_model_discoveries_snapshot_fk
  FOREIGN KEY (key_generation) REFERENCES ai_model_discovery_snapshots(key_generation);

ALTER TABLE ai_model_safety_policy ADD CONSTRAINT ai_policy_caps
  CHECK ((max_input_usd IS NULL OR max_input_usd >= 0) AND (max_output_usd IS NULL OR max_output_usd >= 0));
