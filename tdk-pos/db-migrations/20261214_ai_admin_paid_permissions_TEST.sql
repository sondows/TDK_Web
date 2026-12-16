USE `TDK_POS_TEST`;
-- No employee permission is granted by this migration.
CREATE TABLE `ai_admin_paid_permissions` (
  `staff_id` BIGINT UNSIGNED NOT NULL,
  `enabled` TINYINT NOT NULL DEFAULT 0,
  `revision` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `granted_by_staff_id` BIGINT UNSIGNED NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`staff_id`),
  CONSTRAINT `fk_aapp_staff` FOREIGN KEY (`staff_id`) REFERENCES `staff` (`staff_id`),
  CONSTRAINT `fk_aapp_grantor` FOREIGN KEY (`granted_by_staff_id`) REFERENCES `staff` (`staff_id`),
  CONSTRAINT `ck_aapp_enabled` CHECK (`enabled` IN (0,1)),
  CONSTRAINT `ck_aapp_grant` CHECK (`enabled` = 0 OR `granted_by_staff_id` IS NOT NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
