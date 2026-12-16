import assert from "node:assert/strict";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
dotenv.config({ path: ".env.local", quiet: true });
if (process.env.DB_NAME !== "TDK_POS_TEST") throw new Error("Only TDK_POS_TEST is permitted");
const connection = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER,
  password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
try {
  const [[database]] = await connection.query("SELECT DATABASE() name"); assert.equal(database.name, "TDK_POS_TEST");
  const [[before]] = await connection.query("SELECT COUNT(*) webtoons,(SELECT COUNT(*) FROM webtoon_assets) assets,COALESCE(SUM(revision),0) revisionSum,COALESCE(BIT_XOR(CRC32(CONCAT_WS('|',webtoon_id,slug,title_ko,content_json,translations_json,qr_enabled,public_enabled,sort_order,revision))),0) contentFingerprint FROM webtoons");
  const [[column]] = await connection.query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='webtoons' AND COLUMN_NAME='scene_gap_px'");
  if (!column) await connection.query("ALTER TABLE webtoons ADD COLUMN scene_gap_px INT UNSIGNED NOT NULL DEFAULT 0, ALGORITHM=INSTANT, LOCK=NONE");
  const [[after]] = await connection.query("SELECT COUNT(*) webtoons,(SELECT COUNT(*) FROM webtoon_assets) assets,COALESCE(SUM(revision),0) revisionSum,COALESCE(BIT_XOR(CRC32(CONCAT_WS('|',webtoon_id,slug,title_ko,content_json,translations_json,qr_enabled,public_enabled,sort_order,revision))),0) contentFingerprint,COALESCE(SUM(scene_gap_px),0) gapSum,COALESCE(MAX(scene_gap_px),0) maxGap FROM webtoons");
  for (const key of ["webtoons", "assets", "revisionSum", "contentFingerprint"]) assert.equal(String(after[key]), String(before[key]), `Existing TEST webtoon ${key} changed`);
  assert.equal(Number(after.gapSum), 0); assert.equal(Number(after.maxGap), 0);
  console.log(JSON.stringify({ database: database.name, migration: "20261217_webtoon_scene_gap_TEST.sql", columnPresent: true, existingContentPreserved: true,
    webtoonCount: Number(after.webtoons), assetCount: Number(after.assets), allExistingGapsDefaultedToZero: true }));
} finally { await connection.end(); }
