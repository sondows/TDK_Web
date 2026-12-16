-- Applied to TEST only. Do not execute elsewhere before verifying the target database, backup,
-- MariaDB version and support for INSTANT DDL. Existing rows remain NULL.
-- Application support and TEST verification must be completed before rollout.
ALTER TABLE `menu_localization_sources`
  ADD COLUMN `foreign_korean_short_description` TEXT NULL,
  ALGORITHM=INSTANT, LOCK=NONE;
