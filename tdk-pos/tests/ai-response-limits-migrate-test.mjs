import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const db = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
try {
  assert.equal((await db.query("SELECT DATABASE() name"))[0][0].name, "TDK_POS_TEST");
  const [columns] = await db.query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='ai_assistant_policy' ORDER BY ORDINAL_POSITION");
  assert.ok(columns.length); const names = columns.map(c => c.COLUMN_NAME);
  assert.ok(names.every(name => /^[a-z_]+$/.test(name)));
  const query = `SELECT ${names.map(name => `\`${name}\``).join(",")} FROM ai_assistant_policy ORDER BY policy_id`;
  const hash = rows => createHash("sha256").update(JSON.stringify(rows)).digest("hex");
  const before = hash((await db.query(query))[0]);
  const migration = await readFile(new URL("../db-migrations/20261222_ai_response_limits.sql", import.meta.url), "utf8");
  await db.query(migration);
  assert.equal(hash((await db.query(query))[0]), before);
  const [after] = await db.query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='ai_assistant_policy'");
  for (const name of ["max_question_chars", "history_pairs", "max_input_bytes", "max_output_tokens"]) assert.ok(after.some(row => row.COLUMN_NAME === name));
  console.log("PASS additive TEST migration; previous policy values unchanged");
} finally { await db.end(); }
