import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const c = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
try {
  const [[db]] = await c.query("SELECT DATABASE() AS name"); assert.equal(db.name, "TDK_POS_TEST");
  const [columns] = await c.query("SELECT TABLE_NAME,COLUMN_NAME,COLUMN_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND ((TABLE_NAME='ai_cost_reservations' AND COLUMN_NAME='status') OR (TABLE_NAME='ai_dispatch_requests' AND COLUMN_NAME IN ('charges_verified','total_tokens','settlement_fingerprint','reservation_overrun'))) ");
  const status = columns.find(row => row.COLUMN_NAME === "status"); assert.ok(status);
  const extra = columns.filter(row => row.TABLE_NAME === "ai_dispatch_requests");
  assert.ok(extra.length === 0 || extra.length === 4, "Partial migration: manual inspection required");
  const sql = await readFile(new URL("../db-migrations/20261214_ai_cost_settlement_TEST.sql", import.meta.url), "utf8");
  const statements = sql.split(/;\s*(?:\r?\n|$)/).map(s => s.replace(/^USE[^\n]*\n/, "").trim()).filter(s => s && !/^USE\b/i.test(s));
  if (!status.COLUMN_TYPE.includes("'SETTLED'")) { await c.query(statements[0]); console.log("RESERVATION_ENUM_APPLIED"); }
  if (extra.length === 0) { await c.query(statements[1]); console.log("DISPATCH_COLUMNS_APPLIED"); }
} catch (error) { console.error(JSON.stringify({ code: error.code, errno: error.errno, sqlState: error.sqlState, message: error.sqlMessage ?? error.message })); process.exitCode = 1; }
finally { await c.end(); }
