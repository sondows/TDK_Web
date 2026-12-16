-- PROPOSED ONLY. Do not apply without a separate production change approval.
-- WEBTOON-1 additive TEST migration. Customer and order data are not touched.
CREATE TABLE IF NOT EXISTS `webtoon_display_settings` (
  `setting_id` TINYINT UNSIGNED NOT NULL,
  `list_title_ko` VARCHAR(120) NOT NULL,
  `translations_json` LONGTEXT NOT NULL,
  `columns` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `revision` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `updated_by_staff_id` BIGINT UNSIGNED NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`setting_id`),
  CONSTRAINT `ck_webtoon_display_setting_id` CHECK (`setting_id` = 1),
  CONSTRAINT `ck_webtoon_display_columns` CHECK (`columns` IN (1, 2)),
  CONSTRAINT `ck_webtoon_display_translations_json` CHECK (JSON_VALID(`translations_json`)),
  CONSTRAINT `fk_webtoon_display_staff` FOREIGN KEY (`updated_by_staff_id`) REFERENCES `staff` (`staff_id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `webtoon_display_settings` (`setting_id`, `list_title_ko`, `translations_json`, `columns`)
VALUES (1, '웹툰 이야기', '{}', 1)
ON DUPLICATE KEY UPDATE `setting_id` = VALUES(`setting_id`);

CREATE TABLE IF NOT EXISTS `webtoons` (
  `webtoon_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `slug` VARCHAR(80) NOT NULL,
  `title_ko` VARCHAR(160) NOT NULL,
  `thumbnail_asset_id` CHAR(36) NULL,
  `content_json` LONGTEXT NOT NULL,
  `translations_json` LONGTEXT NOT NULL,
  `qr_enabled` TINYINT NOT NULL DEFAULT 0,
  `public_enabled` TINYINT NOT NULL DEFAULT 0,
  `sort_order` INT UNSIGNED NOT NULL DEFAULT 0,
  `revision` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `updated_by_staff_id` BIGINT UNSIGNED NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`webtoon_id`),
  UNIQUE KEY `uq_webtoons_slug` (`slug`),
  KEY `idx_webtoons_qr_order` (`qr_enabled`, `sort_order`, `webtoon_id`),
  KEY `idx_webtoons_public_order` (`public_enabled`, `sort_order`, `webtoon_id`),
  CONSTRAINT `ck_webtoons_visibility` CHECK (`qr_enabled` IN (0, 1) AND `public_enabled` IN (0, 1)),
  CONSTRAINT `ck_webtoons_content_json` CHECK (JSON_VALID(`content_json`)),
  CONSTRAINT `ck_webtoons_translations_json` CHECK (JSON_VALID(`translations_json`)),
  CONSTRAINT `fk_webtoons_staff` FOREIGN KEY (`updated_by_staff_id`) REFERENCES `staff` (`staff_id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `webtoon_assets` (
  `asset_id` CHAR(36) NOT NULL,
  `webtoon_id` BIGINT UNSIGNED NOT NULL,
  `width` INT UNSIGNED NOT NULL,
  `height` INT UNSIGNED NOT NULL,
  `byte_size` INT UNSIGNED NOT NULL,
  `created_by_staff_id` BIGINT UNSIGNED NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`asset_id`),
  KEY `idx_webtoon_assets_webtoon` (`webtoon_id`, `created_at`),
  CONSTRAINT `fk_webtoon_assets_webtoon` FOREIGN KEY (`webtoon_id`) REFERENCES `webtoons` (`webtoon_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_webtoon_assets_staff` FOREIGN KEY (`created_by_staff_id`) REFERENCES `staff` (`staff_id`) ON DELETE SET NULL,
  CONSTRAINT `ck_webtoon_assets_dimensions` CHECK (`width` > 0 AND `height` > 0 AND `byte_size` > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Normalize the id column when re-running after the initial TEST-only prototype definition.
ALTER TABLE `webtoon_assets` MODIFY `asset_id` CHAR(36) NOT NULL;
