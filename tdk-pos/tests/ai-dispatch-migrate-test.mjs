import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const connection = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
try {
  const [[current]] = await connection.query("SELECT DATABASE() AS name");
  assert.equal(current.name, "TDK_POS_TEST");
  const [tables] = await connection.query("SHOW TABLES LIKE 'ai_dispatch_requests'");
  if (tables.length) console.log("TABLE_EXISTS_NOT_MODIFIED");
  else {
    const sql = (await readFile(new URL("../db-migrations/20261214_ai_dispatch_requests_TEST.sql", import.meta.url), "utf8")).replace(/^USE[^\n]*\n/, "");
    await connection.query(sql);
    console.log("TEST_MIGRATION_APPLIED");
  }
} catch (error) {
  console.error(JSON.stringify({ code: error.code, errno: error.errno, sqlState: error.sqlState, message: error.sqlMessage ?? error.message }));
  process.exitCode = 1;
} finally { await connection.end(); }
