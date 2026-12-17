import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST", "Production migration credentials must come from the reviewed local DB profile");
const apply = process.argv.includes("--apply");
if (apply) {
  assert.equal(process.env.QR_CONTENT_PRODUCTION_BACKUP_CONFIRMED, "YES", "Confirm the recent verified TDK_POS backup before applying this additive migration");
  assert.equal(process.env.QR_CONTENT_PRODUCTION_CHANGE_APPROVED, "YES", "Explicit QR-UI-2 production migration authorization is required");
}
const connection = await mysql.createConnection({
  host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER,
  password: process.env.DB_PASSWORD, database: "TDK_POS", connectTimeout: 5000,
});
const expectedColumns = ["content_item_id", "screen_code", "position_code", "content_type", "translations_json", "webtoon_id", "is_active", "sort_order", "revision", "created_by_staff_id", "updated_by_staff_id", "created_at", "updated_at"];
try {
  const [[identity]] = await connection.query("SELECT DATABASE() AS name, VERSION() AS version");
  assert.equal(identity.name, "TDK_POS", "Refusing to inspect or modify an unexpected database");
  const [[webtoonColumn]] = await connection.execute("SELECT column_type FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='webtoons' AND column_name='webtoon_id'");
  const [[staffColumn]] = await connection.execute("SELECT column_type FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='staff' AND column_name='staff_id'");
  assert.equal(webtoonColumn?.column_type, "bigint(20) unsigned", "webtoons.webtoon_id has an unexpected type");
  assert.equal(staffColumn?.column_type, "bigint(20) unsigned", "staff.staff_id has an unexpected type");
  const [[webtoonTable]] = await connection.execute("SELECT engine,table_collation FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='webtoons'");
  const [[staffTable]] = await connection.execute("SELECT engine,table_collation FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='staff'");
  assert.equal(webtoonTable?.engine, "InnoDB"); assert.equal(staffTable?.engine, "InnoDB");

  const [[table]] = await connection.execute("SELECT table_name FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='qr_content_items'");
  if (!table) {
    if (!apply) {
      console.log(`Preflight passed for TDK_POS (${identity.version}): target table absent; migration is additive and compatible. No write performed.`);
      process.exitCode = 0;
    } else {
      const sql = await readFile("db-migrations/20261216_qr_content_items_PROPOSED_PRODUCTION.sql", "utf8");
      const statements = sql.replace(/^\s*--.*$/gm, "").split(";").map(value => value.trim()).filter(Boolean);
      for (const statement of statements) await connection.query(statement);
    }
  }

  if (table || apply) {
    const [[qrTable]] = await connection.execute("SELECT engine,table_collation FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='qr_content_items'");
    assert.equal(qrTable?.engine, "InnoDB"); assert.equal(qrTable?.table_collation, "utf8mb4_unicode_ci");
    const [columns] = await connection.execute("SELECT column_name,column_type,is_nullable,column_default,extra FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='qr_content_items'");
    const actual = new Set(columns.map(row => row.column_name));
    assert.deepEqual([...actual].sort(), [...expectedColumns].sort(), "Existing/new qr_content_items columns differ from the approved model");
    const byName = new Map(columns.map(row => [row.column_name, row]));
    assert.equal(byName.get("content_item_id").column_type, "bigint(20) unsigned"); assert.match(byName.get("content_item_id").extra, /auto_increment/i);
    assert.equal(byName.get("screen_code").column_type, "enum('order_history','order')");
    assert.equal(byName.get("position_code").column_type, "enum('top','bottom')");
    assert.equal(byName.get("content_type").column_type, "enum('text','webtoon')");
    assert.equal(byName.get("translations_json").column_type, "longtext"); assert.equal(byName.get("translations_json").is_nullable, "YES");
    assert.equal(byName.get("is_active").column_default, "0"); assert.equal(byName.get("revision").column_default, "1");
    assert.equal(byName.get("sort_order").column_default, "0");
    const [foreignKeys] = await connection.execute("SELECT constraint_name,referenced_table_name FROM information_schema.key_column_usage WHERE table_schema=DATABASE() AND table_name='qr_content_items' AND referenced_table_name IS NOT NULL");
    assert.deepEqual(new Set(foreignKeys.map(row => row.constraint_name)), new Set(["fk_qr_content_items_webtoon", "fk_qr_content_items_created_staff", "fk_qr_content_items_updated_staff"]));
    const [indexes] = await connection.execute("SELECT index_name,column_name,seq_in_index FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='qr_content_items'");
    assert.ok(indexes.some(row => row.index_name === "idx_qr_content_items_area_order" && row.column_name === "screen_code" && Number(row.seq_in_index) === 1));
    assert.ok(indexes.some(row => row.index_name === "idx_qr_content_items_webtoon" && row.column_name === "webtoon_id"));
    const [checks] = await connection.execute("SELECT constraint_name FROM information_schema.table_constraints WHERE constraint_schema=DATABASE() AND table_name='qr_content_items' AND constraint_type='CHECK'");
    assert.deepEqual(new Set(checks.map(row => row.constraint_name)), new Set(["ck_qr_content_items_active", "ck_qr_content_items_translations_json", "ck_qr_content_items_target"]));
    const [[rowCount]] = await connection.query("SELECT COUNT(*) AS count FROM qr_content_items");
    console.log(`TDK_POS structure verified${apply && !table ? " and additive migration applied" : " (already present)"}; existing rows: ${rowCount.count}.`);
  }
} finally {
  await connection.end();
}
