-- Preflight existing names and target database before applying. Existing entries are not modified.
CREATE TABLE `ai_knowledge_categories` (
  `category_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(60) NOT NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  `revision` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`category_id`),
  UNIQUE KEY `ai_knowledge_category_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT INTO `ai_knowledge_categories` (`name`)
SELECT DISTINCT `category` FROM `ai_knowledge_entries`;
