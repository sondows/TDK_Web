import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

const env = dotenv.config({ path: ".env.local", quiet: true }).parsed;
assert.equal(env?.DB_NAME, "TDK_POS_TEST");
const db = await mysql.createConnection({ host: env.DB_HOST, port: Number(env.DB_PORT ?? 3306), user: env.DB_USER,
  password: env.DB_PASSWORD, database: "TDK_POS", connectTimeout: 5000 });
try {
  await db.query("SET SESSION TRANSACTION READ ONLY");
  await db.query("START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY");
  const [[identity]] = await db.query("SELECT DATABASE() AS db,VERSION() AS version");
  assert.equal(identity.db, "TDK_POS");
  const [tables] = await db.query("SELECT table_name,engine,table_collation FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('qr_content_items','qr_notices','webtoons') ORDER BY table_name");
  const [columns] = await db.query("SELECT table_name,column_name,column_type,is_nullable,column_default,extra FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name IN ('qr_content_items','qr_notices','webtoons') ORDER BY table_name,ordinal_position");
  const [indexes] = await db.query("SELECT index_name,column_name,seq_in_index,non_unique FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='qr_content_items' ORDER BY index_name,seq_in_index");
  const [fks] = await db.query("SELECT constraint_name,column_name,referenced_table_name,referenced_column_name FROM information_schema.key_column_usage WHERE table_schema=DATABASE() AND table_name='qr_content_items' AND referenced_table_name IS NOT NULL ORDER BY constraint_name");
  const [checks] = await db.query("SELECT constraint_name,check_clause FROM information_schema.check_constraints WHERE constraint_schema=DATABASE() AND constraint_name LIKE 'ck_qr_content_items_%' ORDER BY constraint_name");
  const [items] = await db.query("SELECT * FROM qr_content_items ORDER BY content_item_id");
  const [notices] = await db.query("SELECT * FROM qr_notices ORDER BY notice_id");
  const [webtoons] = await db.query("SELECT * FROM webtoons ORDER BY webtoon_id");
  const [areas] = await db.query("SELECT screen_code,position_code,content_type,is_active,sort_order,COUNT(*) AS count FROM qr_content_items GROUP BY screen_code,position_code,content_type,is_active,sort_order ORDER BY screen_code,position_code,content_type,is_active,sort_order");
  const [[orphan]] = await db.query("SELECT COUNT(*) AS count FROM qr_content_items i LEFT JOIN webtoons w ON w.webtoon_id=i.webtoon_id WHERE i.webtoon_id IS NOT NULL AND w.webtoon_id IS NULL");
  const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
  let joinResult = "ok";
  try { await db.query("SELECT i.notice_id FROM qr_content_items i LEFT JOIN qr_notices n ON i.notice_id=n.notice_id LIMIT 0"); }
  catch (error) { joinResult = error.code ?? "unknown"; }
  console.log(JSON.stringify({ identity, tables, columns, indexes, fks, checks, counts: { items: items.length, notices: notices.length, webtoons: webtoons.length },
    hashes: { items: digest(items), notices: digest(notices), webtoons: digest(webtoons) }, areas, orphanWebtoons: orphan.count, joinResult }));
  await db.rollback();
} finally { await db.end(); }
