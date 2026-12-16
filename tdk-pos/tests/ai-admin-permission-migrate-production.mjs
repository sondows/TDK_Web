import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const options = { host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, connectTimeout: 5000 };
const test = await mysql.createConnection({ ...options, database: "TDK_POS_TEST" });
const prod = await mysql.createConnection({ ...options, database: "TDK_POS" });
const tables = ["staff", "staff_sessions", "program_trust_tokens", "admin_security_owners", "audit_logs", "system_settings", "ai_models", "ai_model_prices", "ai_budget_periods", "ai_cost_reservations", "ai_dispatch_requests"];
async function snapshot() {
  const result = {};
  for (const table of tables) {
    const [rows] = await prod.query(`SELECT * FROM \`${table}\``);
    result[table] = { count: rows.length, hash: createHash("sha256").update(JSON.stringify(rows.map(row => JSON.stringify(row)).sort())).digest("hex") };
  }
  return result;
}
try {
  assert.equal((await test.query("SELECT DATABASE() db"))[0][0].db, "TDK_POS_TEST");
  assert.equal((await prod.query("SELECT DATABASE() db"))[0][0].db, "TDK_POS");
  const [testSql, prodSql] = await Promise.all(["TEST", "PRODUCTION"].map(kind => readFile(new URL(`../db-migrations/20261214_ai_admin_paid_permissions_${kind}.sql`, import.meta.url), "utf8")));
  const stripUse = sql => sql.replace(/^USE[^\n]*\n/, "").replace(/\r\n/g, "\n");
  assert.equal(stripUse(testSql), stripUse(prodSql));
  const staffColumn = async c => (await c.query("SELECT COLUMN_TYPE, IS_NULLABLE, COLUMN_KEY FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='staff' AND COLUMN_NAME='staff_id'"))[0];
  assert.deepEqual(await testColumn(), await prodColumn());
  async function testColumn() { return staffColumn(test); }
  async function prodColumn() { return staffColumn(prod); }
  const [[testCreate]] = await test.query("SHOW CREATE TABLE ai_admin_paid_permissions");
  const [existing] = await prod.query("SHOW TABLES LIKE 'ai_admin_paid_permissions'");
  assert.equal(existing.length, 0, "Production table already exists; do not replace it");
  const before = await snapshot();
  await prod.query("SET SESSION lock_wait_timeout=5");
  await prod.query(stripUse(prodSql));
  const [[prodCreate]] = await prod.query("SHOW CREATE TABLE ai_admin_paid_permissions");
  assert.equal(testCreate["Create Table"], prodCreate["Create Table"]);
  assert.equal((await prod.query("SELECT COUNT(*) n FROM ai_admin_paid_permissions"))[0][0].n, 0);
  assert.deepEqual(await snapshot(), before);
  console.log(JSON.stringify({ database: "TDK_POS", creation: "PASS", testSchemaMatch: true, productionPermissions: 0, protectedHashes: "MATCH", lockWaitSeconds: 5 }));
} catch (error) {
  console.error(JSON.stringify({ code: error.code, message: error.sqlMessage ?? error.message }));
  process.exitCode = 1;
} finally { await test.end(); await prod.end(); }
