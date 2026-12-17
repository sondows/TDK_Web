import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST", "Only TDK_POS_TEST is permitted");
const connection = await mysql.createConnection({
  host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER,
  password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000,
});
try {
  const [[identity]] = await connection.query("SELECT DATABASE() AS name");
  assert.equal(identity.name, "TDK_POS_TEST");
  const migration = await readFile("db-migrations/20261216_qr_content_items_TEST.sql", "utf8");
  for (const statement of migration.split(";").map(value => value.trim()).filter(Boolean)) await connection.query(statement);

  const [columns] = await connection.execute(
    "SELECT column_name,data_type,is_nullable,column_default FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='qr_content_items'",
  );
  const columnNames = new Set(columns.map(row => row.column_name));
  for (const name of ["screen_code", "position_code", "content_type", "translations_json", "webtoon_id", "is_active", "sort_order", "revision", "created_by_staff_id", "updated_by_staff_id"]) assert.ok(columnNames.has(name), `missing ${name}`);
  assert.equal(columns.find(row => row.column_name === "is_active").column_default, "0");
  assert.equal(columns.find(row => row.column_name === "revision").column_default, "1");
  const [foreignKeys] = await connection.execute(
    "SELECT constraint_name,referenced_table_name FROM information_schema.key_column_usage WHERE table_schema=DATABASE() AND table_name='qr_content_items' AND referenced_table_name IS NOT NULL",
  );
  const referencedTables = new Set(foreignKeys.map(row => row.referenced_table_name));
  for (const table of ["webtoons", "staff"]) assert.ok(referencedTables.has(table), `missing ${table} foreign key`);
  if (columnNames.has("notice_id")) assert.ok(referencedTables.has("qr_notices"), "missing notice foreign key");

  const run = randomUUID().replaceAll("-", "").slice(0, 10);
  const [[countsBefore]] = await connection.query("SELECT (SELECT COUNT(*) FROM qr_content_items) AS items, (SELECT COUNT(*) FROM qr_notices) AS notices, (SELECT COUNT(*) FROM webtoons) AS webtoons");
  await connection.beginTransaction();
  try {
    const [webtoonInsert] = await connection.execute(
      "INSERT INTO webtoons (slug,title_ko,content_json,translations_json,qr_enabled,public_enabled) VALUES (?,?, '[]','{}',1,0)",
      [`qr-content-test-${run}`, `TEST-${run}`],
    );
    const webtoonId = Number(webtoonInsert.insertId);
    const translations = { ko: "안내문".repeat(180), en: "English", ja: "日本語", "zh-CN": "简体", "zh-TW": "繁體" };
    const [textInsert] = await connection.execute(
      "INSERT INTO qr_content_items (screen_code,position_code,content_type,translations_json,is_active,sort_order) VALUES ('order_history','top','text',?,0,0)",
      [JSON.stringify(translations)],
    );
    const textId = Number(textInsert.insertId);
    const [linkInsert] = await connection.execute(
      "INSERT INTO qr_content_items (screen_code,position_code,content_type,webtoon_id,is_active,sort_order) VALUES ('order_history','bottom','webtoon',?,1,0)",
      [webtoonId],
    );
    const linkId = Number(linkInsert.insertId);
    await connection.execute("INSERT INTO qr_content_items (screen_code,position_code,content_type,webtoon_id,is_active,sort_order) VALUES ('order','top','webtoon',?,0,0)", [webtoonId]);

    await connection.execute("UPDATE qr_content_items SET revision=revision+1,updated_at=NOW() WHERE content_item_id=? AND revision=1", [textId]);
    const [[saved]] = await connection.execute("SELECT translations_json,revision,is_active FROM qr_content_items WHERE content_item_id=?", [textId]);
    assert.equal(JSON.parse(saved.translations_json).ko, translations.ko);
    assert.equal(JSON.parse(saved.translations_json)["zh-TW"], "繁體");
    assert.equal(Number(saved.revision), 2);
    assert.equal(Number(saved.is_active), 0, "new text rows must default OFF");
    const [stale] = await connection.execute("UPDATE qr_content_items SET revision=revision+1 WHERE content_item_id=? AND revision=1", [textId]);
    assert.equal(stale.affectedRows, 0, "stale revision must not overwrite the row");

    const [[joined]] = await connection.execute(
      "SELECT i.content_type,w.qr_enabled,w.public_enabled FROM qr_content_items i JOIN webtoons w ON w.webtoon_id=i.webtoon_id WHERE i.content_item_id=?",
      [linkId],
    );
    assert.equal(joined.content_type, "webtoon");
    assert.equal(Number(joined.qr_enabled), 1);
    assert.equal(Number(joined.public_enabled), 0, "QR link is independent of external visibility");
    await connection.execute("DELETE FROM qr_content_items WHERE content_item_id=?", [linkId]);
    const [[preservedWebtoon]] = await connection.execute("SELECT webtoon_id FROM webtoons WHERE webtoon_id=?", [webtoonId]);
    assert.equal(Number(preservedWebtoon.webtoon_id), webtoonId, "removing a link must not remove the webtoon");
  } finally {
    await connection.rollback();
  }
  const [[countsAfter]] = await connection.query("SELECT (SELECT COUNT(*) FROM qr_content_items) AS items, (SELECT COUNT(*) FROM qr_notices) AS notices, (SELECT COUNT(*) FROM webtoons) AS webtoons");
  assert.deepEqual(countsAfter, countsBefore, "transactional synthetic records must be rolled back and existing records preserved");
  console.log("QR-UI-2 TEST schema and transaction round-trip passed (TDK_POS_TEST); synthetic rows rolled back.");
} finally {
  await connection.end();
}
