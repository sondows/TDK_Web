import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const connection = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
try {
  assert.equal((await connection.query("SELECT DATABASE() AS name"))[0][0].name, "TDK_POS_TEST");
  const [existing] = await connection.query("SHOW TABLES LIKE 'ai_conversation_turns'");
  const snapshot = async () => {
    const values = [];
    for (const table of ["ai_usage_requests", "ai_access_question_counts", "ai_cost_reservations"]) {
      const [rows] = await connection.query(`SELECT * FROM \`${table}\``);
      values.push([table, createHash("sha256").update(JSON.stringify(rows.map(row => JSON.stringify(row)).sort())).digest("hex")]);
    }
    return values;
  };
  const before = await snapshot();
  if (existing.length) {
    const [columns] = await connection.query("SHOW COLUMNS FROM ai_conversation_turns");
    assert.deepEqual(columns.map(row => row.Field), ["request_id", "conversation_id", "owner_type", "owner_id", "question", "answer", "created_at"], "Existing table differs; refusing migration");
  }
  const sql = await readFile(new URL("../db-migrations/20261222_ai_conversation_turns.sql", import.meta.url), "utf8");
  assert.match(sql, /^CREATE TABLE IF NOT EXISTS ai_conversation_turns\s*\(/);
  await connection.query(sql);
  await connection.query(sql);
  const [columns] = await connection.query("SHOW COLUMNS FROM ai_conversation_turns");
  assert.deepEqual(columns.map(row => row.Field), ["request_id", "conversation_id", "owner_type", "owner_id", "question", "answer", "created_at"]);
  const [indexes] = await connection.query("SHOW INDEX FROM ai_conversation_turns");
  assert(indexes.some(row => row.Key_name === "PRIMARY" && row.Column_name === "request_id" && row.Non_unique === 0));
  assert(indexes.some(row => row.Key_name === "idx_ai_turn_owner_conversation"));
  assert.deepEqual(await snapshot(), before);
  console.log(`PASS TDK_POS_TEST conversation table ${existing.length ? "already existed" : "created"}; repeat migration and protected hashes verified`);
} finally { await connection.end(); }
