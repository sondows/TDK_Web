-- PRODUCTION: review prerequisites and obtain authorization before manual execution.
-- This file has not been executed by the development process.
USE `TDK_POS`;

-- Proposal for MariaDB 10.11. Select the intended database explicitly before running.
-- Existing translations and menu records are not migrated, replaced, or deleted.
CREATE TABLE `menu_localization_sources` (
  `menu_id` BIGINT UNSIGNED NOT NULL,
  `foreign_korean_description` TEXT NULL,
  `revision` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `updated_by_staff_id` BIGINT UNSIGNED NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`menu_id`),
  CONSTRAINT `fk_mls_menu` FOREIGN KEY (`menu_id`) REFERENCES `menus` (`menu_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_mls_staff` FOREIGN KEY (`updated_by_staff_id`) REFERENCES `staff` (`staff_id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `menu_localization_entries` (
  `entry_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `menu_id` BIGINT UNSIGNED NULL,
  `category_id` BIGINT UNSIGNED NULL,
  `modifier_group_id` BIGINT UNSIGNED NULL,
  `modifier_option_id` BIGINT UNSIGNED NULL,
  `origin_id` BIGINT UNSIGNED NULL,
  `field_code` VARCHAR(32) NOT NULL,
  `locale_code` VARCHAR(5) NOT NULL,
  `translated_text` TEXT NOT NULL,
  `source_hash` CHAR(64) NULL,
  `source_kind` VARCHAR(16) NULL,
  `manually_edited` TINYINT NOT NULL DEFAULT 0,
  `updated_by_staff_id` BIGINT UNSIGNED NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`entry_id`),
  UNIQUE KEY `uq_mle_menu` (`menu_id`, `field_code`, `locale_code`),
  UNIQUE KEY `uq_mle_category` (`category_id`, `field_code`, `locale_code`),
  UNIQUE KEY `uq_mle_group` (`modifier_group_id`, `field_code`, `locale_code`),
  UNIQUE KEY `uq_mle_option` (`modifier_option_id`, `field_code`, `locale_code`),
  UNIQUE KEY `uq_mle_origin` (`origin_id`, `field_code`, `locale_code`),
  CONSTRAINT `fk_mle_menu` FOREIGN KEY (`menu_id`) REFERENCES `menus` (`menu_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_mle_category` FOREIGN KEY (`category_id`) REFERENCES `menu_categories` (`category_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_mle_group` FOREIGN KEY (`modifier_group_id`) REFERENCES `modifier_groups` (`modifier_group_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_mle_option` FOREIGN KEY (`modifier_option_id`) REFERENCES `modifier_options` (`modifier_option_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_mle_origin` FOREIGN KEY (`origin_id`) REFERENCES `qr_menu_origin_items` (`origin_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_mle_staff` FOREIGN KEY (`updated_by_staff_id`) REFERENCES `staff` (`staff_id`) ON DELETE SET NULL,
  CONSTRAINT `ck_mle_owner` CHECK ((`menu_id` IS NOT NULL) + (`category_id` IS NOT NULL) + (`modifier_group_id` IS NOT NULL) + (`modifier_option_id` IS NOT NULL) + (`origin_id` IS NOT NULL) = 1),
  CONSTRAINT `ck_mle_locale` CHECK (`locale_code` IN ('en', 'ja', 'zh-CN', 'zh-TW')),
  CONSTRAINT `ck_mle_manual` CHECK (`manually_edited` IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
