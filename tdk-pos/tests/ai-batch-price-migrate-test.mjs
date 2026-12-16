import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const c = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
let step = "preflight";
try {
  const [[row]] = await c.query("SELECT DATABASE() AS name"); assert.equal(row.name, "TDK_POS_TEST");
  const [existing] = await c.query("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('ai_batch_prices','ai_batch_current_prices')");
  assert.equal(existing.length, 0, "Existing or partially applied tables require manual inspection");
  const sql = await readFile(new URL("../db-migrations/20261214_ai_batch_prices_TEST.sql", import.meta.url), "utf8");
  const statements = sql.replace(/^USE[^\n]*\n/, "").replace(/^--[^\n]*\n/gm, "").split(";").map(s => s.trim()).filter(Boolean);
  for (const statement of statements) { step = statement.match(/^CREATE TABLE `([^`]+)`/)?.[1] ?? "invalid"; assert.notEqual(step, "invalid"); await c.query(statement); console.log(`${step}: CREATED`); }
} catch (error) { console.error(JSON.stringify({ step, code: error.code, errno: error.errno, sqlState: error.sqlState, message: error.sqlMessage ?? error.message })); process.exitCode = 1; }
finally { await c.end(); }
