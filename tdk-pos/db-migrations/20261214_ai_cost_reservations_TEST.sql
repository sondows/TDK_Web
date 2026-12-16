USE `TDK_POS_TEST`;

-- Additive only: USD nanodollars, no budget values, no activation and no data migration.
CREATE TABLE `ai_budget_periods` (
  `period_key` CHAR(7) NOT NULL,
  `area` VARCHAR(8) NOT NULL,
  `budget_nano_usd` DECIMAL(30,0) NULL,
  `request_cap_nano_usd` DECIMAL(30,0) NULL,
  `spent_nano_usd` DECIMAL(30,0) NOT NULL DEFAULT 0,
  `reserved_nano_usd` DECIMAL(30,0) NOT NULL DEFAULT 0,
  `revision` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `updated_by_staff_id` BIGINT UNSIGNED NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`period_key`, `area`),
  CONSTRAINT `fk_abp_staff` FOREIGN KEY (`updated_by_staff_id`) REFERENCES `staff` (`staff_id`) ON DELETE SET NULL,
  CONSTRAINT `ck_abp_nonnegative` CHECK ((`budget_nano_usd` IS NULL OR `budget_nano_usd` >= 0) AND (`request_cap_nano_usd` IS NULL OR `request_cap_nano_usd` >= 0) AND `spent_nano_usd` >= 0 AND `reserved_nano_usd` >= 0),
  CONSTRAINT `ck_abp_area` CHECK (`area` IN ('GLOBAL','ADMIN','CUSTOMER')),
  CONSTRAINT `ck_abp_period` CHECK (`period_key` REGEXP '^[0-9]{4}-(0[1-9]|1[0-2])$')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `ai_cost_reservations` (
  `request_id` VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `purpose` ENUM('ORDER','TRANSLATION','ADMIN_DESCRIPTION_GENERATION','ADMIN_TRANSLATION') NOT NULL,
  `area` VARCHAR(8) NOT NULL,
  `period_key` CHAR(7) NOT NULL,
  `global_area` VARCHAR(8) NOT NULL DEFAULT 'GLOBAL',
  `model_id` VARCHAR(160) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `price_version` BIGINT UNSIGNED NOT NULL,
  `model_revision` BIGINT UNSIGNED NOT NULL,
  `key_generation` BIGINT UNSIGNED NOT NULL,
  `input_usd` DECIMAL(20,9) NOT NULL,
  `output_usd` DECIMAL(20,9) NOT NULL,
  `input_token_bound` INT UNSIGNED NOT NULL,
  `output_token_bound` INT UNSIGNED NOT NULL,
  `max_nano_usd` DECIMAL(30,0) NOT NULL,
  `status` ENUM('RESERVED','RELEASED') NOT NULL DEFAULT 'RESERVED',
  `transport_state` ENUM('NOT_SENT','UNKNOWN','SENT') NOT NULL DEFAULT 'NOT_SENT',
  `actor_staff_id` BIGINT UNSIGNED NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`request_id`),
  INDEX `idx_acr_period_area` (`period_key`, `area`, `status`),
  CONSTRAINT `fk_acr_global` FOREIGN KEY (`period_key`,`global_area`) REFERENCES `ai_budget_periods` (`period_key`,`area`),
  CONSTRAINT `fk_acr_area` FOREIGN KEY (`period_key`,`area`) REFERENCES `ai_budget_periods` (`period_key`,`area`),
  CONSTRAINT `fk_acr_price` FOREIGN KEY (`model_id`,`price_version`) REFERENCES `ai_model_prices` (`model_id`,`price_version`),
  CONSTRAINT `fk_acr_staff` FOREIGN KEY (`actor_staff_id`) REFERENCES `staff` (`staff_id`),
  CONSTRAINT `ck_acr_positive` CHECK (`max_nano_usd` >= 0 AND `input_usd` >= 0 AND `output_usd` >= 0 AND `input_token_bound` > 0 AND `output_token_bound` > 0),
  CONSTRAINT `ck_acr_purpose_area` CHECK ((`area` = 'CUSTOMER' AND `purpose` IN ('ORDER','TRANSLATION')) OR (`area` = 'ADMIN' AND `purpose` IN ('ADMIN_DESCRIPTION_GENERATION','ADMIN_TRANSLATION'))),
  CONSTRAINT `ck_acr_global` CHECK (`global_area` = 'GLOBAL')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
