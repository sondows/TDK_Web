USE `TDK_POS_TEST`;

-- MariaDB 10.11; additive only. Existing guidance and translations are not modified.
CREATE TABLE `ai_knowledge_localization_sources` (
  `entry_id` BIGINT UNSIGNED NOT NULL,
  `field_code` VARCHAR(40) NOT NULL,
  `foreign_korean_text` TEXT NULL,
  `revision` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `updated_by_staff_id` BIGINT UNSIGNED NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`entry_id`, `field_code`),
  CONSTRAINT `fk_akls_entry` FOREIGN KEY (`entry_id`) REFERENCES `ai_knowledge_entries` (`entry_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_akls_staff` FOREIGN KEY (`updated_by_staff_id`) REFERENCES `staff` (`staff_id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `ai_knowledge_localization_entries` (
  `entry_id` BIGINT UNSIGNED NOT NULL,
  `field_code` VARCHAR(40) NOT NULL,
  `locale_code` VARCHAR(5) NOT NULL,
  `translated_text` TEXT NOT NULL,
  `source_hash` CHAR(64) NULL,
  `source_kind` VARCHAR(16) NULL,
  `translation_method` VARCHAR(16) NOT NULL,
  `manually_edited` TINYINT NOT NULL DEFAULT 0,
  `revision` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `updated_by_staff_id` BIGINT UNSIGNED NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`entry_id`, `field_code`, `locale_code`),
  CONSTRAINT `fk_akle_entry` FOREIGN KEY (`entry_id`) REFERENCES `ai_knowledge_entries` (`entry_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_akle_staff` FOREIGN KEY (`updated_by_staff_id`) REFERENCES `staff` (`staff_id`) ON DELETE SET NULL,
  CONSTRAINT `ck_akle_locale` CHECK (`locale_code` IN ('en', 'ja', 'zh-CN', 'zh-TW')),
  CONSTRAINT `ck_akle_manual` CHECK (`manually_edited` IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
