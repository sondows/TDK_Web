-- TEST only. Run after backing up the database and confirming DB_NAME=TDK_POS_TEST.
-- Existing usage rows remain unchanged; NULL price/cost means unconfirmed, never free.
ALTER TABLE `ai_usage_requests`
  MODIFY COLUMN `price_version` bigint unsigned NULL,
  ADD COLUMN `reserved_cost_nano_usd` decimal(30,0) NULL AFTER `usage_confirmed`,
  ADD COLUMN `actual_cost_nano_usd` decimal(30,0) NULL AFTER `reserved_cost_nano_usd`;
