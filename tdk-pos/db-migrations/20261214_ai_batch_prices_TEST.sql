USE `TDK_POS_TEST`;
-- Separate Batch-only price history; no price or model is inserted or enabled.
CREATE TABLE `ai_batch_prices` (
  `price_version` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `model_id` VARCHAR(160) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `input_usd` DECIMAL(20,9) NOT NULL,
  `cached_input_usd` DECIMAL(20,9) NOT NULL,
  `output_usd` DECIMAL(20,9) NOT NULL,
  `conditions` VARCHAR(500) NOT NULL,
  `source_url` VARCHAR(500) NOT NULL,
  `support_source_url` VARCHAR(500) NOT NULL,
  `verified_at` DATETIME NOT NULL,
  `effective_from` DATETIME NOT NULL,
  `approval_status` ENUM('DRAFT','APPROVED') NOT NULL DEFAULT 'DRAFT',
  `approved_by_staff_id` BIGINT UNSIGNED NULL,
  `approved_at` DATETIME NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`price_version`),
  UNIQUE KEY `uq_abpr_model_version` (`model_id`,`price_version`),
  CONSTRAINT `fk_abpr_model` FOREIGN KEY (`model_id`) REFERENCES `ai_models` (`model_id`),
  CONSTRAINT `fk_abpr_staff` FOREIGN KEY (`approved_by_staff_id`) REFERENCES `staff` (`staff_id`),
  CONSTRAINT `ck_abpr_prices` CHECK (`input_usd` >= 0 AND `cached_input_usd` >= 0 AND `output_usd` >= 0),
  CONSTRAINT `ck_abpr_approval` CHECK ((`approval_status` = 'DRAFT' AND `approved_by_staff_id` IS NULL AND `approved_at` IS NULL) OR (`approval_status` = 'APPROVED' AND `approved_by_staff_id` IS NOT NULL AND `approved_at` IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE `ai_batch_current_prices` (
  `model_id` VARCHAR(160) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `price_version` BIGINT UNSIGNED NOT NULL,
  `revision` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`model_id`),
  CONSTRAINT `fk_abcp_price` FOREIGN KEY (`model_id`,`price_version`) REFERENCES `ai_batch_prices` (`model_id`,`price_version`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
