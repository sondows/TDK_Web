-- Apply only to TDK_POS_TEST after confirming the column is absent.
SET SESSION lock_wait_timeout = 5;
ALTER TABLE modifier_groups ADD COLUMN deleted_at DATETIME NULL, ALGORITHM=INSTANT, LOCK=NONE;
