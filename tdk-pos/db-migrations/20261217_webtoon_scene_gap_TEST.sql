-- Additive, TEST-only scene spacing setting. Existing rows receive the neutral 0px default.
ALTER TABLE `webtoons`
  ADD COLUMN IF NOT EXISTS `scene_gap_px` INT UNSIGNED NOT NULL DEFAULT 0,
  ALGORITHM=INSTANT,
  LOCK=NONE;
