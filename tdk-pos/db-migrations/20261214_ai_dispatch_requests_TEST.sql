USE `TDK_POS_TEST`;
-- Additive request state only; no existing reservation is made dispatchable.
CREATE TABLE `ai_dispatch_requests` (
  `request_id` VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `idempotency_hash` CHAR(64) NOT NULL,
  `fingerprint` CHAR(64) NOT NULL,
  `subject_hash` CHAR(64) NOT NULL,
  `state` ENUM('RESERVED','DISPATCHING','RESPONSE_RECEIVED','SETTLED','UNKNOWN','RELEASED') NOT NULL DEFAULT 'RESERVED',
  `cached_input_usd` DECIMAL(20,9) NULL,
  `cache_status` ENUM('PRICED','UNSUPPORTED','UNKNOWN') NULL,
  `input_tokens` INT UNSIGNED NULL,
  `cached_input_tokens` INT UNSIGNED NULL,
  `output_tokens` INT UNSIGNED NULL,
  `reasoning_tokens` INT UNSIGNED NULL,
  `response_id` VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `response_model` VARCHAR(160) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `received_at` DATETIME NULL,
  `actual_nano_usd` DECIMAL(30,0) NULL,
  `settled_at` DATETIME NULL,
  `uncertainty_code` VARCHAR(64) NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`request_id`),
  UNIQUE KEY `uq_adr_idempotency` (`idempotency_hash`),
  UNIQUE KEY `uq_adr_response` (`response_id`),
  CONSTRAINT `fk_adr_reservation` FOREIGN KEY (`request_id`) REFERENCES `ai_cost_reservations` (`request_id`),
  CONSTRAINT `ck_adr_nonnegative` CHECK ((`cached_input_usd` IS NULL OR `cached_input_usd` >= 0) AND (`actual_nano_usd` IS NULL OR `actual_nano_usd` >= 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
