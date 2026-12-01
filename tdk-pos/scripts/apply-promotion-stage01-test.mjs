import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const connection = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST" });
try {
  const [[current]] = await connection.query("SELECT DATABASE() name");
  assert.equal(current.name, "TDK_POS_TEST");
  const [existing] = await connection.query("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('promotions','promotion_events')");
  if (existing.length) throw new Error("Existing promotion tables require explicit schema review");
  const migration = await readFile("db-migrations/20261201_promotion_stage01.sql", "utf8");
  for (const statement of migration.split(";").map(s => s.trim()).filter(Boolean)) await connection.query(statement);
  const [tables] = await connection.query("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('promotions','promotion_events')");
  assert.equal(tables.length, 2);
  console.log("TDK_POS_TEST promotion schema created");
} finally { await connection.end(); }
