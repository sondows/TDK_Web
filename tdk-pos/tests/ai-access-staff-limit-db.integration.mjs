import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST"); process.env.NODE_ENV = "test";
const direct = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
const connection = { beginTransaction: async () => {}, commit: async () => {}, rollback: () => direct.rollback(), release: () => {}, query: (...args) => direct.query(...args), execute: (...args) => direct.execute(...args) };
globalThis.__tdkonMysqlPool = { query: (...args) => direct.query(...args), execute: (...args) => direct.execute(...args), getConnection: async () => connection };
const tables = ["ai_assistant_policy", "ai_access_question_counts", "ai_usage_requests", "ai_question_daily_counts", "ai_question_session_counts", "audit_logs", "system_settings"];
async function snapshot() { const result = {}; for (const table of tables) { const [rows] = await direct.query(`SELECT * FROM \`${table}\``); result[table] = createHash("sha256").update(JSON.stringify(rows.map(row => JSON.stringify(row)).sort())).digest("hex"); } return result; }
let before;
try {
  assert.equal((await direct.query("SELECT DATABASE() name"))[0][0].name, "TDK_POS_TEST");
  assert.equal((await direct.query("SELECT policy_id FROM ai_assistant_policy WHERE policy_id=1"))[0].length, 0);
  before = await snapshot();
  const { DEFAULT_ASSISTANT_POLICY: p } = await import("../src/lib/ai-assistant-policy-model.ts");
  const { executeAccessCountedMock } = await import("../src/lib/ai-access-counted-mock.ts");
  const subjectId = 1000000000000 + randomBytes(4).readUInt32BE(), hash = () => randomBytes(32).toString("hex");
  const make = () => ({ requestId: `staff_${randomUUID()}`, subjectHash: hash(), idempotencyHash: hash(), requestDigest: hash(), purpose: "TRANSLATION", modelId: "synthetic-model", priceVersion: 71, inputBytes: 100, outputTokenBound: 100 });
  await direct.beginTransaction();
  await direct.execute("INSERT INTO ai_assistant_policy (policy_id,revision,table_limit,external_limit,staff_unlimited,staff_daily_limit,staff_general_questions,customer_role,staff_role) VALUES (1,0,20,10,0,1,0,?,?)", [p.customerRole, p.staffRole]);
  const verify = async () => ({ type: "STAFF", subjectId }), provider = async () => ({ success: true, usage: null });
  await executeAccessCountedMock(make(), verify, provider, { day: async () => "8999-12-31" });
  await executeAccessCountedMock(make(), verify, provider, { day: async () => "9000-01-01" });
  const [counts] = await direct.execute("SELECT period_key,call_count FROM ai_access_question_counts WHERE access_type='STAFF' AND subject_id=? ORDER BY period_key", [subjectId]);
  assert.deepEqual(counts.map(r => [r.period_key, r.call_count]), [["8999-12-31", 1], ["9000-01-01", 1]]);
  await assert.rejects(executeAccessCountedMock(make(), verify, provider, { day: async () => "9000-01-01" }), /ACCESS_QUESTION_LIMIT/);
  assert.deepEqual(await snapshot(), before);
  console.log("PASS TEST DB finite staff per-day counter; all fixture changes rolled back");
} finally {
  await direct.rollback().catch(() => {});
  if (before) assert.deepEqual(await snapshot(), before);
  delete globalThis.__tdkonMysqlPool;
  await direct.end();
}
