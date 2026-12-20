import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

// Restricted to the reviewed migration and the observed, completely unmodified
// production schema. Never retries DDL or executes compensating DDL.
const apply = process.argv.includes("--apply");
assert.ok(process.argv.every(arg => arg === process.argv[0] || arg === process.argv[1] || arg === "--apply"));
const migration = await readFile("db-migrations/20261217_qr_notice_links_PROPOSED_PRODUCTION.sql", "utf8");
assert.equal(createHash("sha256").update(migration).digest("hex"), "644f538eceefa6ddd63baf29dab4e2295c95d74dec9aa823c7c88ebff8652c69", "Migration differs from reviewed SQL");
const statements = migration.replace(/^--.*$/gm, "").split(";").map(value => value.trim()).filter(Boolean);
assert.equal(statements.length, 12);
const env = dotenv.config({ path: ".env.local", quiet: true }).parsed;
assert.equal(env?.DB_NAME, "TDK_POS_TEST");
assert.equal(env.DB_HOST, "192.168.0.83");
const db = await mysql.createConnection({ host: env.DB_HOST, port: Number(env.DB_PORT ?? 3306), user: env.DB_USER,
  password: env.DB_PASSWORD, database: "TDK_POS", connectTimeout: 5000 });
const digest = rows => createHash("sha256").update(JSON.stringify(rows)).digest("hex");
async function snapshot() {
  const [items] = await db.query("SELECT content_item_id,screen_code,position_code,content_type,translations_json,webtoon_id,is_active,sort_order,revision,created_by_staff_id,updated_by_staff_id,created_at,updated_at FROM qr_content_items ORDER BY content_item_id");
  const [notices] = await db.query("SELECT * FROM qr_notices ORDER BY notice_id");
  const [webtoons] = await db.query("SELECT * FROM webtoons ORDER BY webtoon_id");
  return { counts: { items: items.length, notices: notices.length, webtoons: webtoons.length }, hashes: { items: digest(items), notices: digest(notices), webtoons: digest(webtoons) } };
}
try {
  const [[identity]] = await db.query("SELECT DATABASE() AS db,VERSION() AS version");
  assert.equal(identity.db, "TDK_POS");
  assert.match(identity.version, /^10\.11\.18-MariaDB/);
  await db.query("SET SESSION lock_wait_timeout=5");
  await db.query("SET SESSION innodb_lock_wait_timeout=5");
  const [tables] = await db.query("SELECT table_name,engine FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('qr_content_items','qr_notices','webtoons')");
  assert.equal(tables.length, 3);
  assert.ok(tables.every(table => table.engine === "InnoDB"));
  const [columns] = await db.query("SELECT table_name,column_name,column_type,is_nullable FROM information_schema.columns WHERE table_schema=DATABASE() AND ((table_name='qr_content_items' AND column_name IN ('notice_id','content_type')) OR (table_name='qr_notices' AND column_name='notice_id'))");
  assert.equal(columns.find(row => row.table_name === "qr_content_items" && row.column_name === "notice_id"), undefined, "Unexpected partial migration");
  assert.equal(columns.find(row => row.table_name === "qr_content_items" && row.column_name === "content_type")?.column_type, "enum('text','webtoon')");
  assert.equal(columns.find(row => row.table_name === "qr_notices" && row.column_name === "notice_id")?.column_type, "bigint(20) unsigned");
  const [indexes] = await db.query("SELECT index_name FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='qr_content_items' AND index_name='idx_qr_content_items_notice'");
  const [fks] = await db.query("SELECT constraint_name FROM information_schema.referential_constraints WHERE constraint_schema=DATABASE() AND table_name='qr_content_items' AND constraint_name='fk_qr_content_items_notice'");
  assert.equal(indexes.length, 0); assert.equal(fks.length, 0);
  const [checks] = await db.query("SELECT check_clause FROM information_schema.check_constraints WHERE constraint_schema=DATABASE() AND constraint_name='ck_qr_content_items_target'");
  assert.equal(checks.length, 1);
  assert.ok(/webtoon_id/i.test(checks[0].check_clause) && !/notice_id/i.test(checks[0].check_clause));
  const [[orphan]] = await db.query("SELECT COUNT(*) AS count FROM qr_content_items i LEFT JOIN webtoons w ON w.webtoon_id=i.webtoon_id WHERE i.webtoon_id IS NOT NULL AND w.webtoon_id IS NULL");
  assert.equal(Number(orphan.count), 0);
  const before = await snapshot();
  console.log(JSON.stringify({ stage: "preflight", db: identity.db, version: identity.version, before, statements: statements.length, apply }));
  if (!apply) { console.log("READ-ONLY PREFLIGHT: PASS; no DDL executed"); }
  else {
    for (const [index, statement] of statements.entries()) {
      try { await db.query(statement); console.log(JSON.stringify({ stage: "sql", statement: index + 1, status: "ok" })); }
      catch (error) { console.error(JSON.stringify({ stage: "sql", statement: index + 1, status: "failed", code: error.code ?? "unknown", partialDdlPossible: true })); throw error; }
    }
    const [postColumns] = await db.query("SELECT column_name,column_type,is_nullable FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='qr_content_items' AND column_name IN ('notice_id','content_type')");
    assert.equal(postColumns.find(row => row.column_name === "notice_id")?.column_type, "bigint(20) unsigned");
    assert.equal(postColumns.find(row => row.column_name === "notice_id")?.is_nullable, "YES");
    assert.equal(postColumns.find(row => row.column_name === "content_type")?.column_type, "enum('text','webtoon','notice')");
    const [postIndex] = await db.query("SELECT column_name FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='qr_content_items' AND index_name='idx_qr_content_items_notice'");
    assert.deepEqual(postIndex.map(row => row.column_name), ["notice_id"]);
    const [postFk] = await db.query("SELECT k.column_name,k.referenced_table_name,k.referenced_column_name,r.delete_rule FROM information_schema.key_column_usage k JOIN information_schema.referential_constraints r ON r.constraint_schema=k.constraint_schema AND r.constraint_name=k.constraint_name AND r.table_name=k.table_name WHERE k.table_schema=DATABASE() AND k.table_name='qr_content_items' AND k.constraint_name='fk_qr_content_items_notice'");
    assert.equal(postFk.length, 1); assert.equal(postFk[0].column_name, "notice_id"); assert.equal(postFk[0].referenced_table_name, "qr_notices"); assert.equal(postFk[0].referenced_column_name, "notice_id"); assert.equal(postFk[0].delete_rule, "RESTRICT");
    const [postChecks] = await db.query("SELECT check_clause FROM information_schema.check_constraints WHERE constraint_schema=DATABASE() AND constraint_name='ck_qr_content_items_target'");
    assert.equal(postChecks.length, 1); assert.match(postChecks[0].check_clause, /notice_id/i);
    await db.query("SELECT i.notice_id FROM qr_content_items i LEFT JOIN qr_notices n ON i.notice_id=n.notice_id LIMIT 0");
    const after = await snapshot();
    assert.deepEqual(after, before, "Data changed; inspect concurrent activity and stop");
    console.log(JSON.stringify({ stage: "postflight", after, join: "ok", status: "pass" }));
  }
} finally { await db.end(); }
