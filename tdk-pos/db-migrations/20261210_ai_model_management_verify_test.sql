-- TEST DB only. Run the entire file in ONE connection, including ROLLBACK.
-- Only temporary synthetic rows are inserted; do not add COMMIT.
-- If a statement fails, execute ROLLBACK immediately in the same session.
-- InnoDB AUTO_INCREMENT counters may advance even when rows are rolled back.
USE `TDK_POS_TEST`;
SELECT DATABASE() AS selected_database;

START TRANSACTION;
SET @ai_test_model = CONCAT('tdk-ai2a2a-test-', REPLACE(UUID(), '-', ''));

INSERT INTO ai_models (model_id, display_name, created_by_staff_id, updated_by_staff_id)
VALUES (@ai_test_model, 'Synthetic test model', 0, 0);

-- Unknown prices remain NULL. No API key, actual model, or card data is used.
INSERT INTO ai_model_prices
  (model_id, input_usd, cached_input_usd, cache_status, output_usd,
   service_tier, conditions_text, source_url, effective_from)
VALUES
  (@ai_test_model, NULL, NULL, 'UNKNOWN', NULL,
   'default', 'synthetic verification only', 'https://example.invalid/', '2026-01-01 00:00:00');
SET @ai_unknown_version = LAST_INSERT_ID();

-- Exact decimal values and genuine zero are stored separately from NULL.
INSERT INTO ai_model_prices
  (model_id, input_usd, cached_input_usd, cache_status, output_usd,
   service_tier, conditions_text, source_url, effective_from)
VALUES
  (@ai_test_model, '0.100000001', '0.000000000', 'PRICED', '0.500000009',
   'default', 'synthetic verification only', 'https://example.invalid/', '2026-01-02 00:00:00');
SET @ai_priced_version = LAST_INSERT_ID();

UPDATE ai_models SET current_price_version = @ai_priced_version WHERE model_id = @ai_test_model;

-- Each column should return 1. These checks do not exercise every FK or CHECK.
SELECT
  m.enabled = 0 AND m.order_enabled = 0 AND m.translation_enabled = 0 AS initially_off,
  m.current_price_version = p.price_version AS current_price_reference,
  u.input_usd IS NULL AND u.cached_input_usd IS NULL AND u.output_usd IS NULL AS unknown_is_null,
  p.input_usd = CAST('0.100000001' AS DECIMAL(20,9)) AS exact_input,
  p.cached_input_usd = CAST('0.000000000' AS DECIMAL(20,9)) AS zero_is_zero,
  p.output_usd = CAST('0.500000009' AS DECIMAL(20,9)) AS exact_output,
  p.price_version <> u.price_version AS distinct_price_versions,
  p.currency = 'USD' AND p.unit_tokens = 1000000 AS default_units,
  p.approval_status = 'DRAFT' AND u.approval_status = 'DRAFT' AS initially_unapproved
FROM ai_models m
JOIN ai_model_prices u ON u.price_version = @ai_unknown_version AND u.model_id = m.model_id
JOIN ai_model_prices p ON p.price_version = @ai_priced_version AND p.model_id = m.model_id
WHERE m.model_id = @ai_test_model;

ROLLBACK;

-- Both counts should be 0 after rollback.
SELECT
  (SELECT COUNT(*) FROM ai_models WHERE model_id = @ai_test_model) AS remaining_models,
  (SELECT COUNT(*) FROM ai_model_prices WHERE model_id = @ai_test_model) AS remaining_prices;
