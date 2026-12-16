USE `TDK_POS_TEST`;
-- Additive settlement metadata; existing rows remain unverified and unmodified.
ALTER TABLE `ai_cost_reservations` MODIFY COLUMN `status` ENUM('RESERVED','RELEASED','SETTLED') NOT NULL DEFAULT 'RESERVED';
ALTER TABLE `ai_dispatch_requests` ADD COLUMN `charges_verified` TINYINT NULL AFTER `cache_status`, ADD COLUMN `total_tokens` BIGINT UNSIGNED NULL AFTER `reasoning_tokens`, ADD COLUMN `settlement_fingerprint` CHAR(64) NULL AFTER `actual_nano_usd`, ADD COLUMN `reservation_overrun` TINYINT NULL AFTER `settlement_fingerprint`;
