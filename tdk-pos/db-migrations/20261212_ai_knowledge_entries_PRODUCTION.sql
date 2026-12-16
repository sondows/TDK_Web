-- TDK_POS production migration. Execute manually only after verifying server and database.
-- Stop if ai_knowledge_entries already exists; inspect its structure rather than replacing it.
-- MariaDB DDL commits implicitly. No knowledge content or default settings are inserted.
USE `TDK_POS`;

CREATE TABLE `ai_knowledge_entries` (
  `entry_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `kind` ENUM('STORE','FOOD','GUIDE','FAQ') NOT NULL,
  `category` VARCHAR(60) NOT NULL,
  `menu_id` BIGINT UNSIGNED NULL,
  `title` VARCHAR(200) NOT NULL,
  `content` TEXT NOT NULL,
  `food_details` TEXT NULL,
  `enabled` TINYINT NOT NULL DEFAULT 0,
  `sort_order` INT NOT NULL DEFAULT 0,
  `revision` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `created_by_staff_id` BIGINT UNSIGNED NOT NULL,
  `updated_by_staff_id` BIGINT UNSIGNED NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `ai_knowledge_kind_enabled_sort` (`kind`, `enabled`, `sort_order`),
  INDEX `ai_knowledge_menu` (`menu_id`),
  CONSTRAINT `ai_knowledge_menu_fk` FOREIGN KEY (`menu_id`) REFERENCES `menus` (`menu_id`),
  CONSTRAINT `ai_knowledge_creator_fk` FOREIGN KEY (`created_by_staff_id`) REFERENCES `staff` (`staff_id`),
  CONSTRAINT `ai_knowledge_updater_fk` FOREIGN KEY (`updated_by_staff_id`) REFERENCES `staff` (`staff_id`),
  CONSTRAINT `ai_knowledge_enabled_flag` CHECK (`enabled` IN (0,1)),
  CONSTRAINT `ai_knowledge_food_menu` CHECK (`kind` <> 'FOOD' OR `menu_id` IS NOT NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
