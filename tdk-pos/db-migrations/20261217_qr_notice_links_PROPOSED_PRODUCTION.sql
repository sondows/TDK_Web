-- PROPOSED ONLY: verify server compatibility, backup, locking and approval before use.
-- MariaDB 10.11; this script preserves existing rows and must not be run on TEST.
ALTER TABLE qr_content_items ADD COLUMN IF NOT EXISTS notice_id BIGINT UNSIGNED NULL;
ALTER TABLE qr_content_items MODIFY COLUMN content_type ENUM('text','webtoon','notice') NOT NULL;
SET @qr_notice_check_done = (SELECT COUNT(*) FROM information_schema.check_constraints WHERE constraint_schema = DATABASE() AND constraint_name = 'ck_qr_content_items_target' AND check_clause LIKE '%notice_id%');
SET @qr_notice_check_sql = IF(@qr_notice_check_done > 0, 'DO 0', 'ALTER TABLE qr_content_items DROP CONSTRAINT IF EXISTS ck_qr_content_items_target, ADD CONSTRAINT ck_qr_content_items_target CHECK ((content_type = ''text'' AND translations_json IS NOT NULL AND webtoon_id IS NULL AND notice_id IS NULL) OR (content_type = ''webtoon'' AND translations_json IS NULL AND webtoon_id IS NOT NULL AND notice_id IS NULL) OR (content_type = ''notice'' AND translations_json IS NULL AND webtoon_id IS NULL AND notice_id IS NOT NULL AND NOT (screen_code = ''order'' AND position_code = ''bottom'')))');
PREPARE qr_notice_check_stmt FROM @qr_notice_check_sql;
EXECUTE qr_notice_check_stmt;
DEALLOCATE PREPARE qr_notice_check_stmt;
ALTER TABLE qr_content_items ADD INDEX IF NOT EXISTS idx_qr_content_items_notice (notice_id);
SET @qr_notice_fk_sql = IF(EXISTS (SELECT 1 FROM information_schema.referential_constraints WHERE constraint_schema = DATABASE() AND table_name = 'qr_content_items' AND constraint_name = 'fk_qr_content_items_notice'), 'DO 0', 'ALTER TABLE qr_content_items ADD CONSTRAINT fk_qr_content_items_notice FOREIGN KEY (notice_id) REFERENCES qr_notices(notice_id) ON DELETE RESTRICT');
PREPARE qr_notice_fk_stmt FROM @qr_notice_fk_sql;
EXECUTE qr_notice_fk_stmt;
DEALLOCATE PREPARE qr_notice_fk_stmt;
