-- PROPOSED ONLY. Apply only after the TEST migration and production change approval.
-- QR-UI-2 additive schema; existing qr_notices and operational data remain untouched.
CREATE TABLE IF NOT EXISTS `qr_content_items` (
  `content_item_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `screen_code` ENUM('order_history', 'order') NOT NULL,
  `position_code` ENUM('top', 'bottom') NOT NULL,
  `content_type` ENUM('text', 'webtoon') NOT NULL,
  `translations_json` LONGTEXT NULL,
  `webtoon_id` BIGINT UNSIGNED NULL,
  `is_active` TINYINT NOT NULL DEFAULT 0,
  `sort_order` INT UNSIGNED NOT NULL DEFAULT 0,
  `revision` BIGINT UNSIGNED NOT NULL DEFAULT 1,
  `created_by_staff_id` BIGINT UNSIGNED NULL,
  `updated_by_staff_id` BIGINT UNSIGNED NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`content_item_id`),
  KEY `idx_qr_content_items_area_order` (`screen_code`, `position_code`, `sort_order`, `content_item_id`),
  KEY `idx_qr_content_items_webtoon` (`webtoon_id`),
  CONSTRAINT `ck_qr_content_items_active` CHECK (`is_active` IN (0, 1)),
  CONSTRAINT `ck_qr_content_items_translations_json` CHECK (`translations_json` IS NULL OR JSON_VALID(`translations_json`)),
  CONSTRAINT `ck_qr_content_items_target` CHECK (
    (`content_type` = 'text' AND `translations_json` IS NOT NULL AND `webtoon_id` IS NULL)
    OR (`content_type` = 'webtoon' AND `translations_json` IS NULL AND `webtoon_id` IS NOT NULL)
  ),
  CONSTRAINT `fk_qr_content_items_webtoon` FOREIGN KEY (`webtoon_id`) REFERENCES `webtoons` (`webtoon_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_qr_content_items_created_staff` FOREIGN KEY (`created_by_staff_id`) REFERENCES `staff` (`staff_id`) ON DELETE SET NULL,
  CONSTRAINT `fk_qr_content_items_updated_staff` FOREIGN KEY (`updated_by_staff_id`) REFERENCES `staff` (`staff_id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
