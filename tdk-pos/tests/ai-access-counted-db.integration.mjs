import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
process.env.NODE_ENV = "test";
const direct = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
const base = 1000000000000 + randomBytes(4).readUInt32BE();
const subjects = [base, base + 1, base + 2, base + 3];
const ids = Array.from({ length: 14 }, () => `access_${randomUUID()}`);
const marker = `SYNTHETIC_${randomBytes(12).toString("hex")}`;
const tables = ["ai_models", "ai_model_prices", "system_settings", "audit_logs", "ai_budget_periods", "ai_cost_reservations", "ai_dispatch_requests", "ai_usage_requests", "ai_question_daily_counts", "ai_question_session_counts"];
let pool, ready = false, createdPolicy = false, before;
async function snapshot() {
  const result = {};
  for (const table of tables) { const [rows] = await direct.query(`SELECT * FROM \`${table}\``); result[table] = createHash("sha256").update(JSON.stringify(rows.map(row => JSON.stringify(row)).sort())).digest("hex"); }
  return result;
}
try {
  assert.equal((await direct.query("SELECT DATABASE() name"))[0][0].name, "TDK_POS_TEST");
  before = await snapshot();
  for (const path of ["../db-migrations/20261222_ai_assistant_policy.sql", "../db-migrations/20261222_ai_access_question_counts.sql", "../db-migrations/20261222_ai_unlimited_policy.sql"]) {
    const sql = await readFile(new URL(path, import.meta.url), "utf8");
    for (const statement of sql.split(";").map(s => s.trim()).filter(Boolean)) await direct.query(statement);
  }
  // Snapshot usage again because the migration adds a nullable column.
  before = await snapshot();
  const [policy] = await direct.query("SELECT policy_id FROM ai_assistant_policy WHERE policy_id=1");
  assert.equal(policy.length, 0, "Existing policy must not be overwritten by fixture");
  const [occupied] = await direct.query("SELECT subject_id FROM ai_access_question_counts WHERE subject_id IN (?)", [subjects]);
  const [existing] = await direct.query("SELECT request_id FROM ai_usage_requests WHERE request_id IN (?)", [ids]);
  assert.equal(occupied.length + existing.length, 0); ready = true;
  const { pool: appPool } = await import("../src/db/index.ts"); pool = appPool;
  assert.equal((await pool.query("SELECT DATABASE() name"))[0][0].name, "TDK_POS_TEST");
  const { executeAccessCountedMock } = await import("../src/lib/ai-access-counted-mock.ts");
  const hash = () => randomBytes(32).toString("hex");
  const make = i => ({ requestId: ids[i], subjectHash: hash(), idempotencyHash: hash(), requestDigest: hash(), purpose: "ORDER", modelId: "synthetic-model", priceVersion: 71, inputBytes: 100, outputTokenBound: 100 });
  const access = (type, subjectId) => async () => ({ type, subjectId });
  let calls = 0; const provider = async () => { calls++; return { success: true, usage: { inputTokens: 10, cachedInputTokens: 2, outputTokens: 4, reasoningTokens: 1 } }; };
  await direct.execute("INSERT INTO ai_access_question_counts(access_type,subject_id,period_key,call_count) VALUES ('TABLE',?,'lifetime',19),('EXTERNAL',?,'lifetime',9)", [subjects[0], subjects[1]]);
  // Default unlimited still counts the whole visit, including amounts already at the nominal limits.
  await executeAccessCountedMock(make(8), access("TABLE", subjects[0]), provider);
  await executeAccessCountedMock(make(9), access("TABLE", subjects[0]), provider);
  await executeAccessCountedMock(make(10), access("EXTERNAL", subjects[1]), provider);
  await executeAccessCountedMock(make(4), access("STAFF", subjects[2]), provider);
  assert.equal((await direct.execute("SELECT call_count FROM ai_access_question_counts WHERE access_type='TABLE' AND subject_id=? AND period_key='lifetime'", [subjects[0]]))[0][0].call_count, 21);
  assert.equal((await direct.execute("SELECT call_count FROM ai_access_question_counts WHERE access_type='EXTERNAL' AND subject_id=? AND period_key='lifetime'", [subjects[1]]))[0][0].call_count, 10);
  assert.equal((await direct.execute("SELECT call_count FROM ai_access_question_counts WHERE access_type='STAFF' AND subject_id=?", [subjects[2]]))[0][0].call_count, 1);
  await direct.execute(`INSERT INTO ai_assistant_policy (policy_id,revision,table_limit,table_unlimited,external_limit,external_unlimited,staff_unlimited,staff_daily_limit,staff_general_questions,customer_role,staff_role) VALUES (1,0,22,0,10,0,1,50,0,?,?)`, [marker, marker]);
  createdPolicy = true;
  await assert.rejects(executeAccessCountedMock(make(7), access("TABLE", subjects[0]), provider, { expectedPolicyRevision: 1 }), /AI_POLICY_CHANGED/);
  assert.equal((await direct.execute("SELECT request_id FROM ai_usage_requests WHERE request_id=?", [ids[7]]))[0].length, 0);
  const first = make(0), second = make(1), callsBeforeRace = calls;
  const race = await Promise.allSettled([executeAccessCountedMock(first, access("TABLE", subjects[0]), provider), executeAccessCountedMock(second, access("TABLE", subjects[0]), provider)]);
  assert.equal(race.filter(x => x.status === "fulfilled").length, 1); assert.match(String(race.find(x => x.status === "rejected").reason), /ACCESS_QUESTION_LIMIT/);
  assert.equal(calls, callsBeforeRace + 1);
  const winner = race[0].status === "fulfilled" ? first : second;
  assert.equal((await executeAccessCountedMock(winner, access("TABLE", subjects[0]), provider)).duplicate, true);
  await assert.rejects(executeAccessCountedMock(winner, access("TABLE", subjects[2]), provider), /REQUEST_CONFLICT/);
  await assert.rejects(executeAccessCountedMock(make(3), access("EXTERNAL", subjects[1]), provider), /ACCESS_QUESTION_LIMIT/);
  await direct.execute("UPDATE ai_assistant_policy SET table_unlimited=1,external_unlimited=1 WHERE policy_id=1 AND customer_role=?", [marker]);
  await executeAccessCountedMock(make(2), access("EXTERNAL", subjects[1]), provider);
  await executeAccessCountedMock(make(11), access("TABLE", subjects[0]), provider);
  const [[preserved]] = await direct.execute("SELECT table_limit,external_limit FROM ai_assistant_policy WHERE policy_id=1");
  assert.deepEqual([preserved.table_limit, preserved.external_limit], [22, 10]);
  await direct.execute("UPDATE ai_assistant_policy SET table_unlimited=0 WHERE policy_id=1 AND customer_role=?", [marker]);
  await assert.rejects(executeAccessCountedMock(make(12), access("TABLE", subjects[0]), provider), /ACCESS_QUESTION_LIMIT/);
  await direct.beginTransaction();
  try {
    await direct.execute("UPDATE ai_assistant_policy SET table_unlimited=1 WHERE policy_id=1 AND customer_role=?", [marker]);
    let finished = false;
    const pending = executeAccessCountedMock(make(13), access("TABLE", subjects[0]), provider).finally(() => { finished = true; });
    const result = Promise.allSettled([pending]);
    await new Promise(resolve => setTimeout(resolve, 150)); assert.equal(finished, false);
    await direct.commit();
    assert.equal((await result)[0].status, "fulfilled");
  } catch (error) { await direct.rollback(); throw error; }
  await executeAccessCountedMock(make(5), access("ADMIN", subjects[3]), provider);
  const [noAdmin] = await direct.execute("SELECT * FROM ai_access_question_counts WHERE subject_id=?", [subjects[3]]); assert.equal(noAdmin.length, 0);
  await assert.rejects(executeAccessCountedMock(make(6), access("TABLE", subjects[3]), provider, { afterCounters: async conn => conn.query("SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='SYNTHETIC_ERROR'") }));
  assert.equal((await direct.execute("SELECT * FROM ai_access_question_counts WHERE subject_id=?", [subjects[3]]))[0].length, 0);
  assert.equal((await direct.execute("SELECT request_id FROM ai_usage_requests WHERE request_id=?", [ids[6]]))[0].length, 0);
  const [explain] = await direct.execute("EXPLAIN SELECT call_count FROM ai_access_question_counts WHERE access_type=? AND subject_id=? AND period_key=?", ["TABLE", subjects[0], "lifetime"]);
  assert.equal(explain[0].key, "PRIMARY");
  console.log("PASS unlimited counts, toggle preserves limits, existing usage, race, idempotence and rollback");
} finally {
  if (ready) {
    await direct.query("DELETE FROM ai_usage_requests WHERE request_id IN (?)", [ids]);
    await direct.query("DELETE FROM ai_access_question_counts WHERE subject_id IN (?)", [subjects]);
    if (createdPolicy) { const [removed] = await direct.execute("DELETE FROM ai_assistant_policy WHERE policy_id=1 AND customer_role=? AND staff_role=?", [marker, marker]); assert.equal(removed.affectedRows, 1); }
    assert.equal((await direct.query("SELECT request_id FROM ai_usage_requests WHERE request_id IN (?)", [ids]))[0].length, 0);
    assert.equal((await direct.query("SELECT subject_id FROM ai_access_question_counts WHERE subject_id IN (?)", [subjects]))[0].length, 0);
    assert.deepEqual(await snapshot(), before);
    console.log("PASS synthetic rows removed and protected hashes unchanged");
  }
  if (pool) await pool.end();
  await direct.end();
}
