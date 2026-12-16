-- PROPOSAL ONLY: not validated or applied. Do not execute until the application
-- transactions and TEST integration tests are ready for this exact schema.
-- TEST ONLY. DDL implicitly commits; verify backup and existing table definition.
USE `TDK_POS_TEST`;

CREATE TABLE ai_model_price_reviews (
  review_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  model_id VARCHAR(160) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  base_price_version BIGINT UNSIGNED NULL,
  status ENUM('PENDING','APPROVED','SUPERSEDED') NOT NULL DEFAULT 'PENDING',
  reason_code ENUM('PRICE_CHANGED','CURRENCY_UNCONFIRMED','UNIT_UNCONFIRMED',
    'UNIT_CHANGED','CONDITIONS_CHANGED','CHARGES_UNCONFIRMED','FORMAT_UNSUPPORTED') NOT NULL,
  reason_detail TEXT NOT NULL,
  source_url VARCHAR(500) NOT NULL,
  document_fingerprint CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  document_scope TEXT NULL,
  checked_at DATETIME NOT NULL,
  automatic_conditions TEXT NULL,
  manual_conditions_required TEXT NOT NULL,
  administrator_evidence TEXT NULL,
  confirmed_by_staff_id BIGINT UNSIGNED NULL,
  confirmed_at DATETIME NULL,
  approved_price_version BIGINT UNSIGNED NULL,
  revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX ai_price_review_model_status (model_id, status, review_id),
  INDEX ai_price_review_base_price (model_id, base_price_version),
  INDEX ai_price_review_approved_price (model_id, approved_price_version),
  CONSTRAINT ai_price_review_model_fk FOREIGN KEY (model_id) REFERENCES ai_models(model_id),
  CONSTRAINT ai_price_review_base_fk FOREIGN KEY (model_id, base_price_version)
    REFERENCES ai_model_prices(model_id, price_version),
  CONSTRAINT ai_price_review_approved_fk FOREIGN KEY (model_id, approved_price_version)
    REFERENCES ai_model_prices(model_id, price_version),
  CONSTRAINT ai_price_review_staff_fk FOREIGN KEY (confirmed_by_staff_id) REFERENCES staff(staff_id),
  CONSTRAINT ai_price_review_approval CHECK (status <> 'APPROVED' OR
    (document_fingerprint IS NOT NULL AND document_scope IS NOT NULL AND administrator_evidence IS NOT NULL
      AND confirmed_by_staff_id IS NOT NULL AND confirmed_at IS NOT NULL AND approved_price_version IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
