-- Select TDK_POS_TEST explicitly before execution. Existing columns are preserved.
SET @qr_label_sql = IF(EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='menus' AND COLUMN_NAME='qr_title_label_enabled'), 'SELECT 1', 'ALTER TABLE menus ADD COLUMN qr_title_label_enabled TINYINT NOT NULL DEFAULT 0');
PREPARE qr_label_stmt FROM @qr_label_sql;
EXECUTE qr_label_stmt;
DEALLOCATE PREPARE qr_label_stmt;
SET @qr_label_sql = IF(EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='menus' AND COLUMN_NAME='qr_title_label'), 'SELECT 1', 'ALTER TABLE menus ADD COLUMN qr_title_label VARCHAR(30) NOT NULL DEFAULT ''''');
PREPARE qr_label_stmt FROM @qr_label_sql;
EXECUTE qr_label_stmt;
DEALLOCATE PREPARE qr_label_stmt;
SET @qr_label_sql = IF(EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='menus' AND COLUMN_NAME='qr_title_label_color'), 'SELECT 1', 'ALTER TABLE menus ADD COLUMN qr_title_label_color VARCHAR(7) NOT NULL DEFAULT ''#D32F2F''');
PREPARE qr_label_stmt FROM @qr_label_sql;
EXECUTE qr_label_stmt;
DEALLOCATE PREPARE qr_label_stmt;
