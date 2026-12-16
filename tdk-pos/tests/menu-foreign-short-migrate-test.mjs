import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const connection = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
try {
  const [[info]] = await connection.query("SELECT DATABASE() AS name, VERSION() AS version");
  assert.equal(info.name, "TDK_POS_TEST");
  const [columns] = await connection.query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='menu_localization_sources' ORDER BY ORDINAL_POSITION");
  assert.ok(columns.length > 0);
  assert.ok(!columns.some(column => column.COLUMN_NAME === "foreign_korean_short_description"), "column already exists");
  const names = columns.map(column => `\`${column.COLUMN_NAME}\``).join(",");
  const hash = rows => createHash("sha256").update(JSON.stringify(rows.map(row => JSON.stringify(row)).sort())).digest("hex");
  const [before] = await connection.query(`SELECT ${names} FROM menu_localization_sources`);
  await connection.query("SET SESSION lock_wait_timeout=5");
  const statement = (await readFile(new URL("../db-migrations/20261215_menu_localization_foreign_short_PROPOSED.sql", import.meta.url), "utf8")).replace(/^--.*$/gm, "").trim();
  await connection.query(statement);
  const [after] = await connection.query(`SELECT ${names} FROM menu_localization_sources`);
  const [[nulls]] = await connection.query("SELECT COUNT(*) AS n FROM menu_localization_sources WHERE foreign_korean_short_description IS NOT NULL");
  assert.equal(after.length, before.length);
  assert.equal(hash(after), hash(before));
  assert.equal(Number(nulls.n), 0);
  console.log(JSON.stringify({ database: info.name, version: info.version, alter: "INSTANT", previousRows: before.length, previousDataHash: "MATCH", newValues: "NULL" }));
} finally { await connection.end(); }
