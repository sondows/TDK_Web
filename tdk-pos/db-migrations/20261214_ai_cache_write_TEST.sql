USE `TDK_POS_TEST`;
-- Additive NULL columns; no backfill or historical price approval.
ALTER TABLE `ai_model_prices`
  ADD COLUMN `cache_write_30m_usd` DECIMAL(22,11) NULL,
  ADD COLUMN `cache_write_condition` VARCHAR(32) NULL,
  ALGORITHM=INSTANT, LOCK=NONE;
ALTER TABLE `ai_cost_reservations`
  ADD COLUMN `cache_write_30m_usd` DECIMAL(22,11) NULL,
  ADD COLUMN `cache_write_condition` VARCHAR(32) NULL,
  ALGORITHM=INSTANT, LOCK=NONE;
ALTER TABLE `ai_dispatch_requests`
  ADD COLUMN `cache_write_30m_tokens` INT UNSIGNED NULL,
  ADD COLUMN `cache_write_12h_tokens` INT UNSIGNED NULL,
  ALGORITHM=INSTANT, LOCK=NONE;
