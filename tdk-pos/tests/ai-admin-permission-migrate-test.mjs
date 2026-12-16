import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
dotenv.config({ path: ".env.local", quiet: true }); assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const c = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
try {
  const [[row]] = await c.query("SELECT DATABASE() name"); assert.equal(row.name, "TDK_POS_TEST");
  const [found] = await c.query("SHOW TABLES LIKE 'ai_admin_paid_permissions'");
  if (found.length) console.log("TABLE_EXISTS_NOT_MODIFIED");
  else { const sql = (await readFile(new URL("../db-migrations/20261214_ai_admin_paid_permissions_TEST.sql", import.meta.url), "utf8")).replace(/^USE[^\n]*\n/, ""); await c.query(sql); console.log("TEST_PERMISSION_TABLE_CREATED"); }
} catch (error) { console.error(JSON.stringify({ code: error.code, errno: error.errno, sqlState: error.sqlState, message: error.sqlMessage ?? error.message })); process.exitCode = 1; }
finally { await c.end(); }
