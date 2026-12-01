-- Apply to TDK_POS_TEST only after checking the selected database.
CREATE TABLE IF NOT EXISTS promotion_versions (
  promotion_id BIGINT UNSIGNED NOT NULL,
  revision INT UNSIGNED NOT NULL,
  rule_snapshot LONGTEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (promotion_id, revision),
  CONSTRAINT fk_promotion_versions_promotion FOREIGN KEY (promotion_id) REFERENCES promotions(promotion_id)
) ENGINE=InnoDB;
