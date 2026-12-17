import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const db = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
try {
  const [[identity]] = await db.query("SELECT DATABASE() name");
  assert.equal(identity.name, "TDK_POS_TEST");
  const snapshot = async () => {
    const [items] = await db.query("SELECT content_item_id,screen_code,position_code,content_type,translations_json,webtoon_id,is_active,sort_order,revision FROM qr_content_items ORDER BY content_item_id");
    const [notices] = await db.query("SELECT notice_id,translations_json,is_active,sort_order FROM qr_notices ORDER BY notice_id");
    return createHash("sha256").update(JSON.stringify({ items, notices })).digest("hex");
  };
  const before = await snapshot();
  const migration = await readFile("db-migrations/20261217_qr_notice_links_TEST.sql", "utf8");
  const statements = migration.replace(/^--.*$/gm, "").split(";").map(s => s.trim()).filter(Boolean);
  for (let pass = 0; pass < 2; pass++) for (const statement of statements) await db.query(statement);
  assert.equal(await snapshot(), before, "existing rows must remain unchanged");
  await db.beginTransaction();
  try {
    const json = JSON.stringify({ ko: { title: "TEST", blocks: [] } });
    const [insert] = await db.execute("INSERT INTO qr_notices (translations_json,sort_order,is_active) VALUES (?,0,0)", [json]);
    const noticeId = insert.insertId;
    for (const [screen, position] of [["order_history", "top"], ["order_history", "bottom"], ["order", "top"]]) {
      await db.execute("INSERT INTO qr_content_items (screen_code,position_code,content_type,notice_id,is_active,sort_order) VALUES (?,?,'notice',?,1,0)", [screen, position, noticeId]);
    }
    const [items] = await db.execute("SELECT content_item_id,revision FROM qr_content_items WHERE notice_id=? ORDER BY content_item_id", [noticeId]);
    assert.equal(items.length, 3);
    await db.execute("UPDATE qr_content_items SET is_active=0,revision=revision+1 WHERE content_item_id=? AND revision=?", [items[0].content_item_id, items[0].revision]);
    const [stale] = await db.execute("UPDATE qr_content_items SET is_active=1,revision=revision+1 WHERE content_item_id=? AND revision=?", [items[0].content_item_id, items[0].revision]);
    assert.equal(stale.affectedRows, 0);
    const [second] = await db.execute("INSERT INTO qr_notices (translations_json,sort_order,is_active) VALUES (?,0,0)", [json]);
    await db.execute("UPDATE qr_content_items SET notice_id=? WHERE content_item_id=?", [second.insertId, items[0].content_item_id]);
    await db.execute("UPDATE qr_notices SET translations_json=? WHERE notice_id=?", [JSON.stringify({ ko: { title: "UPDATED", blocks: [] } }), second.insertId]);
    const [[updated]] = await db.execute("SELECT n.translations_json FROM qr_content_items i JOIN qr_notices n ON n.notice_id=i.notice_id WHERE i.content_item_id=?", [items[0].content_item_id]);
    assert.equal(JSON.parse(updated.translations_json).ko.title, "UPDATED");
    await assert.rejects(db.execute("DELETE FROM qr_notices WHERE notice_id=?", [noticeId]));
    await assert.rejects(db.execute("INSERT INTO qr_content_items (screen_code,position_code,content_type,notice_id) VALUES ('order','bottom','notice',?)", [noticeId]));
    await assert.rejects(db.execute("INSERT INTO qr_content_items (screen_code,position_code,content_type,notice_id) VALUES ('order','top','notice',?)", [Number(noticeId) + 100000000]));
    await db.execute("DELETE FROM qr_content_items WHERE notice_id=?", [noticeId]);
    await db.execute("DELETE FROM qr_content_items WHERE notice_id=?", [second.insertId]);
    const [deleted] = await db.execute("DELETE FROM qr_notices WHERE notice_id=?", [noticeId]);
    assert.equal(deleted.affectedRows, 1);
    await db.execute("DELETE FROM qr_notices WHERE notice_id=?", [second.insertId]);
  } finally { await db.rollback(); }
  assert.equal(await snapshot(), before);
  console.log("PASS TEST migration twice, existing data hash, three locations, FK and CHECK; synthetic transaction rolled back");
} finally { await db.end(); }
