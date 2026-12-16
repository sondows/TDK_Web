import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const db = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
const targets = [
  { name: "management_name", type: "varchar(150)", sql: "ALTER TABLE modifier_groups ADD COLUMN management_name VARCHAR(150) NULL, ALGORITHM=INSTANT, LOCK=NONE" },
  { name: "default_option_id", type: "bigint(20) unsigned", sql: "ALTER TABLE modifier_groups ADD COLUMN default_option_id BIGINT UNSIGNED NULL, ALGORITHM=INSTANT, LOCK=NONE" },
];
async function digest() {
  const [rows] = await db.query("SELECT * FROM modifier_groups");
  const normalized = rows.map(row => { const copy = { ...row }; for (const target of targets) delete copy[target.name]; return JSON.stringify(copy); }).sort();
  return { count: rows.length, hash: createHash("sha256").update(JSON.stringify(normalized)).digest("hex") };
}
try {
  const [[identity]] = await db.query("SELECT DATABASE() AS name,VERSION() AS version"); assert.equal(identity.name,"TDK_POS_TEST");
  const [columns] = await db.query("SELECT COLUMN_NAME AS name,COLUMN_TYPE AS type,IS_NULLABLE AS nullable FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='modifier_groups'");
  for (const target of targets) { const existing = columns.find(row => row.name === target.name); if (existing) assert.ok(existing.type.toLowerCase() === target.type && existing.nullable === "YES"); }
  const before = await digest(); await db.query("SET SESSION lock_wait_timeout=5");
  for (const target of targets) if (!columns.some(row => row.name === target.name)) await db.query(target.sql);
  assert.deepEqual(await digest(), before);
  console.log(JSON.stringify({ database: identity.name, version: identity.version, algorithm: "INSTANT", protectedData: "MATCH", columns: targets.map(target => target.name) }));
} finally { await db.end(); }
