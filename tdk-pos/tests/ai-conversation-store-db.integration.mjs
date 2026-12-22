import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const options = { host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 };
const direct = await mysql.createConnection(options), pool = mysql.createPool({ ...options, connectionLimit: 1 });
const protectedTables = ["ai_usage_requests", "ai_cost_reservations", "ai_models", "ai_model_prices", "system_settings", "audit_logs"];
const hash = value => createHash("sha256").update(value).digest("hex");
async function snapshot() {
  const result = {};
  for (const table of protectedTables) { const [rows] = await direct.query(`SELECT * FROM \`${table}\``); result[table] = hash(JSON.stringify(rows.map(row => JSON.stringify(row)).sort())); }
  return result;
}
let before;
try {
  assert.equal((await direct.query("SELECT DATABASE() AS name"))[0][0].name, "TDK_POS_TEST");
  before = await snapshot();
  const conn = await pool.getConnection();
  try {
    await conn.query("CREATE TEMPORARY TABLE tmp_ai_usage_requests LIKE ai_usage_requests");
    await conn.query("ALTER TABLE tmp_ai_usage_requests RENAME TO ai_usage_requests");
    const sql = await readFile(new URL("../db-migrations/20261222_ai_conversation_turns.sql", import.meta.url), "utf8");
    await conn.query(sql.replace("CREATE TABLE IF NOT EXISTS", "CREATE TEMPORARY TABLE"));
  } finally { conn.release(); }
  globalThis.__tdkonMysqlPool = pool;
  const store = await import("../src/lib/ai-conversation-store.ts");
  const owner = { type: "TABLE", subjectId: 111 }, other = { type: "TABLE", subjectId: 222 }, conversationId = "synthetic_conversation_01";
  const subject = hash("ai-assistant:TABLE:111");
  for (let i = 1; i <= 6; i++) {
    const requestId = `synthetic_request_${i}`;
    await pool.execute("INSERT INTO ai_usage_requests (request_id,idempotency_hash,subject_hash,fingerprint,model_id,purpose,price_version,state,created_at,access_type) VALUES (?,?,?,?,?,'ORDER',1,'SUCCEEDED',UTC_TIMESTAMP(6),'TABLE')", [requestId, hash(`id${i}`), subject, hash(`fp${i}`), "synthetic"]);
    await store.saveAiTurn(owner, { requestId, conversationId, question: `question ${i}`, answer: `answer ${i}` });
  }
  assert.deepEqual((await store.loadRecentAiTurns(owner, conversationId, 5)).map(item => item.question), ["question 2", "question 3", "question 4", "question 5", "question 6"]);
  assert.deepEqual(await store.loadRecentAiTurns(other, conversationId, 5), []);
  await assert.rejects(store.saveAiTurn(other, { requestId: "synthetic_request_1", conversationId, question: "x", answer: "y" }), /CONVERSATION_REQUEST_DENIED/);
  await assert.rejects(store.saveAiTurn(owner, { requestId: "synthetic_request_1", conversationId, question: "x", answer: "y" }));
  assert.equal((await store.loadRecentAiTurns(owner, conversationId, 50)).length, 6);
  console.log("PASS TEST DB temporary tables: owner isolation, recent history and duplicate prevention");
} finally {
  await pool.end(); delete globalThis.__tdkonMysqlPool;
  try { if (before) { assert.deepEqual(await snapshot(), before); console.log("PASS protected TEST DB hashes unchanged"); } }
  finally { await direct.end(); }
}
