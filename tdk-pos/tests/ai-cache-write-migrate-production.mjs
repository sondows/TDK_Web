import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
dotenv.config({ path: ".env.local", quiet: true }); assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const mode = process.argv[2]; assert.ok(["--preflight", "--apply"].includes(mode));
const cfg = { host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, connectTimeout: 5000 };
const test = await mysql.createConnection({ ...cfg, database: "TDK_POS_TEST" });
const prod = await mysql.createConnection({ ...cfg, database: "TDK_POS" });
const tables = ["ai_model_prices", "ai_cost_reservations", "ai_dispatch_requests"];
const additions = { ai_model_prices: ["cache_write_30m_usd", "cache_write_condition"], ai_cost_reservations: ["cache_write_30m_usd", "cache_write_condition"], ai_dispatch_requests: ["cache_write_30m_tokens", "cache_write_12h_tokens"] };
const protectedTables = ["staff", "system_settings", "ai_models", "ai_model_prices", "ai_budget_periods", "ai_cost_reservations", "ai_dispatch_requests", "audit_logs"];
const hash = rows => createHash("sha256").update(JSON.stringify(rows.map(row => JSON.stringify(row)).sort())).digest("hex");
async function columns(conn, table) { return (await conn.execute("SELECT COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE,COLUMN_DEFAULT,CHARACTER_SET_NAME,COLLATION_NAME,EXTRA FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY ORDINAL_POSITION", [table]))[0]; }
async function snapshot() {
  const result = {};
  for (const table of protectedTables) {
    const col = (await columns(prod, table)).filter(row => !additions[table]?.includes(row.COLUMN_NAME)).map(row => row.COLUMN_NAME);
    const [rows] = await prod.query(`SELECT ${col.map(x => `\`${x}\``).join(",")} FROM \`${table}\``);
    result[table] = { count: rows.length, hash: hash(rows) };
  }
  return result;
}
try {
  const [[t]] = await test.query("SELECT DATABASE() name,VERSION() version"), [[p]] = await prod.query("SELECT DATABASE() name,VERSION() version");
  assert.equal(t.name, "TDK_POS_TEST"); assert.equal(p.name, "TDK_POS"); assert.equal(t.version, p.version);
  for (const table of tables) {
    const tc = await columns(test, table), pc = await columns(prod, table);
    assert.ok(additions[table].every(name => tc.some(row => row.COLUMN_NAME === name)), `${table}: TEST incomplete`);
    assert.ok(additions[table].every(name => !pc.some(row => row.COLUMN_NAME === name)), `${table}: production exists or partial`);
    assert.deepEqual(tc.filter(row => !additions[table].includes(row.COLUMN_NAME)), pc, `${table}: existing columns differ`);
  }
  const sql = (await readFile(new URL("../db-migrations/20261214_ai_cache_write_PRODUCTION.sql", import.meta.url), "utf8")).replace(/^USE[^\n]*\n/, "").replace(/^--[^\n]*\n/gm, "");
  const statements = sql.split(";").map(x => x.trim()).filter(Boolean); assert.equal(statements.length, 3);
  if (mode === "--preflight") { console.log(JSON.stringify({ mode: "READ_ONLY", database: p.name, version: p.version, existingColumns: "MATCH", productionAdditions: "ABSENT", testAdditions: "PRESENT" })); }
  else {
    const before = await snapshot(); await prod.query("SET SESSION lock_wait_timeout=5");
    for (const [i, statement] of statements.entries()) { await prod.query(statement); console.log(JSON.stringify({ table: tables[i], alter: "INSTANT_PASS" })); }
    for (const table of tables) {
      assert.deepEqual(await columns(test, table), await columns(prod, table), `${table}: final structure differs`);
      const [[row]] = await prod.query(`SELECT COUNT(*) n FROM \`${table}\` WHERE ${additions[table].map(x => `\`${x}\` IS NOT NULL`).join(" OR ")}`); assert.equal(row.n, 0);
    }
    assert.deepEqual(await snapshot(), before);
    console.log(JSON.stringify({ database: p.name, version: p.version, schema: "MATCH", oldDataHashes: "MATCH", newValues: "NULL", lockWaitSeconds: 5 }));
  }
} catch (error) { console.error(JSON.stringify({ code: error.code, message: error.sqlMessage ?? error.message })); process.exitCode = 1; }
finally { await test.end(); await prod.end(); }
