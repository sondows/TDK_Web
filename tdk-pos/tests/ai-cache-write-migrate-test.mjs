import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
dotenv.config({ path: ".env.local", quiet: true }); assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const c = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
const tables = ["ai_model_prices", "ai_cost_reservations", "ai_dispatch_requests"];
const additions = { ai_model_prices: ["cache_write_30m_usd", "cache_write_condition"], ai_cost_reservations: ["cache_write_30m_usd", "cache_write_condition"], ai_dispatch_requests: ["cache_write_30m_tokens", "cache_write_12h_tokens"] };
const snapshots = {};
try {
  const [[db]] = await c.query("SELECT DATABASE() name,VERSION() version"); assert.equal(db.name, "TDK_POS_TEST");
  for (const table of tables) {
    const [columns] = await c.execute("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY ORDINAL_POSITION", [table]);
    assert.ok(additions[table].every(name => !columns.some(col => col.COLUMN_NAME === name)), `${table}: already or partially migrated`);
    const [rows] = await c.query(`SELECT * FROM \`${table}\``);
    snapshots[table] = { columns: columns.map(col => col.COLUMN_NAME), count: rows.length, hash: createHash("sha256").update(JSON.stringify(rows.map(row => JSON.stringify(row)).sort())).digest("hex") };
  }
  const sql = (await readFile(new URL("../db-migrations/20261214_ai_cache_write_TEST.sql", import.meta.url), "utf8")).replace(/^USE[^\n]*\n/, "").replace(/^--[^\n]*\n/gm, "");
  const statements = sql.split(";").map(x => x.trim()).filter(Boolean); assert.equal(statements.length, 3);
  await c.query("SET SESSION lock_wait_timeout=5");
  for (const [index, statement] of statements.entries()) { await c.query(statement); console.log(JSON.stringify({ table: tables[index], alter: "INSTANT_PASS" })); }
  for (const table of tables) {
    const names = snapshots[table].columns.map(name => `\`${name}\``).join(",");
    const [rows] = await c.query(`SELECT ${names} FROM \`${table}\``);
    assert.equal(rows.length, snapshots[table].count); assert.equal(createHash("sha256").update(JSON.stringify(rows.map(row => JSON.stringify(row)).sort())).digest("hex"), snapshots[table].hash);
    const [nulls] = await c.query(`SELECT COUNT(*) n FROM \`${table}\` WHERE ${additions[table].map(name => `\`${name}\` IS NOT NULL`).join(" OR ")}`); assert.equal(nulls[0].n, 0);
  }
  console.log(JSON.stringify({ database: db.name, version: db.version, previousColumnsHash: "MATCH", newValues: "NULL", lockWaitSeconds: 5 }));
} catch (error) { console.error(JSON.stringify({ code: error.code, message: error.sqlMessage ?? error.message })); process.exitCode = 1; }
finally { await c.end(); }
