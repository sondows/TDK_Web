import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
process.env.NODE_ENV = "test";
const direct = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
const token = randomBytes(8).toString("hex"), settingKey = `test_question_${token}`;
const year = 8000 + randomBytes(2).readUInt16BE() % 900;
const days = [1, 2, 3, 4, 5].map(n => `${year}-01-0${n}`);
const sessionId = 1000000000000 + randomBytes(4).readUInt32BE();
const ids = Array.from({ length: 12 }, () => `s2_${randomUUID()}`);
const tables = ["ai_models", "ai_model_prices", "system_settings", "audit_logs", "ai_budget_periods", "ai_cost_reservations", "ai_dispatch_requests", "ai_usage_requests", "table_sessions"];
let appPool, ready = false, before;
async function snapshot() {
  const result = {};
  for (const table of tables) {
    const [rows] = await direct.query(`SELECT * FROM \`${table}\``);
    result[table] = createHash("sha256").update(JSON.stringify(rows.map(row => JSON.stringify(row)).sort())).digest("hex");
  }
  return result;
}
try {
  assert.equal((await direct.query("SELECT DATABASE() AS name"))[0][0].name, "TDK_POS_TEST");
  before = await snapshot();
  const sql = await readFile(new URL("../db-migrations/20261222_ai_question_counters.sql", import.meta.url), "utf8");
  for (const statement of sql.split(";").map(x => x.trim()).filter(Boolean)) await direct.query(statement);
  const [occupiedDays] = await direct.query("SELECT seoul_day FROM ai_question_daily_counts WHERE seoul_day IN (?)", [days]);
  const [occupiedSessions] = await direct.execute("SELECT session_id FROM ai_question_session_counts WHERE session_id=?", [sessionId]);
  const [occupiedIds] = await direct.query("SELECT request_id FROM ai_usage_requests WHERE request_id IN (?)", [ids]);
  const [occupiedKey] = await direct.execute("SELECT setting_key FROM system_settings WHERE setting_key=?", [settingKey]);
  assert.equal(occupiedDays.length + occupiedSessions.length + occupiedIds.length + occupiedKey.length, 0);
  ready = true;
  const { pool } = await import("../src/db/index.ts"); appPool = pool;
  assert.equal((await pool.query("SELECT DATABASE() name"))[0][0].name, "TDK_POS_TEST");
  const { executeCountedUsageMock } = await import("../src/lib/ai-question-counted-mock.ts");
  const hash = () => randomBytes(32).toString("hex");
  const make = i => ({ requestId: ids[i], subjectHash: hash(), idempotencyHash: hash(), requestDigest: hash(), purpose: "ORDER", modelId: "synthetic-model", priceVersion: 71, inputTokenBound: 100, outputTokenBound: 100 });
  const policy = async () => ({ sessionId });
  let calls = 0;
  const provider = async () => { calls++; return { success: true, usage: { inputTokens: 10, cachedInputTokens: 2, outputTokens: 4, reasoningTokens: 1 } }; };
  const options = day => ({ settingKey, day: async () => day });
  await assert.rejects(executeCountedUsageMock(make(0), policy, provider, options(days[0])), /QUESTION_LIMIT_UNSET/);
  await direct.execute("INSERT INTO system_settings (setting_key,setting_value) VALUES (?,?)", [settingKey, JSON.stringify({ revision: 0, daily: 1, session: 5 })]);
  const a = make(0), b = make(1);
  const race = await Promise.allSettled([executeCountedUsageMock(a, policy, provider, options(days[0])), executeCountedUsageMock(b, policy, provider, options(days[0]))]);
  assert.equal(race.filter(x => x.status === "fulfilled").length, 1); assert.equal(calls, 1);
  assert.match(String(race.find(x => x.status === "rejected").reason), /DAILY_QUESTION_LIMIT/);
  const [[daily]] = await direct.execute("SELECT call_count FROM ai_question_daily_counts WHERE seoul_day=?", [days[0]]);
  const [[session]] = await direct.execute("SELECT call_count FROM ai_question_session_counts WHERE session_id=?", [sessionId]);
  assert.equal(daily.call_count, 1); assert.equal(session.call_count, 1);
  const winner = race[0].status === "fulfilled" ? a : b;
  assert.equal((await executeCountedUsageMock(winner, policy, provider, options(days[0]))).duplicate, true); assert.equal(calls, 1);
  await direct.execute("UPDATE system_settings SET setting_value=? WHERE setting_key=?", [JSON.stringify({ revision: 1, daily: 5, session: 1 }), settingKey]);
  await assert.rejects(executeCountedUsageMock(make(2), policy, provider, options(days[1])), /SESSION_QUESTION_LIMIT/);
  const [missing] = await direct.execute("SELECT call_count FROM ai_question_daily_counts WHERE seoul_day=?", [days[1]]); assert.equal(missing.length, 0);
  await direct.execute("UPDATE system_settings SET setting_value=? WHERE setting_key=?", [JSON.stringify({ revision: 2, daily: 5, session: 5 }), settingKey]);
  const unknown = make(3);
  assert.equal((await executeCountedUsageMock(unknown, policy, async () => { throw Error("network"); }, options(days[1]))).state, "UNKNOWN");
  assert.equal((await executeCountedUsageMock(unknown, policy, provider, options(days[1]))).state, "UNKNOWN"); assert.equal(calls, 1);
  await assert.rejects(executeCountedUsageMock(make(4), async () => { throw Error("AUTH_DENIED"); }, provider, options(days[2])), /AUTH_DENIED/);
  let ticks = 0;
  await executeCountedUsageMock(make(5), policy, provider, { settingKey, day: async () => ++ticks === 1 ? days[2] : days[3] });
  const [oldDay] = await direct.execute("SELECT call_count FROM ai_question_daily_counts WHERE seoul_day=?", [days[2]]); assert.equal(oldDay.length, 0);
  const [[newDay]] = await direct.execute("SELECT call_count FROM ai_question_daily_counts WHERE seoul_day=?", [days[3]]); assert.equal(newDay.call_count, 1);
  await direct.execute("UPDATE system_settings SET setting_value=? WHERE setting_key=?", [JSON.stringify({ revision: 3, daily: 10, session: 4 }), settingKey]);
  const sessionRace = await Promise.allSettled([executeCountedUsageMock(make(6), policy, provider, options(days[4])), executeCountedUsageMock(make(7), policy, provider, options(days[4]))]);
  assert.equal(sessionRace.filter(x => x.status === "fulfilled").length, 1);
  assert.match(String(sessionRace.find(x => x.status === "rejected").reason), /SESSION_QUESTION_LIMIT/);
  const [[sessionAfterRace]] = await direct.execute("SELECT call_count FROM ai_question_session_counts WHERE session_id=?", [sessionId]); assert.equal(sessionAfterRace.call_count, 4);
  await direct.execute("UPDATE system_settings SET setting_value=? WHERE setting_key=?", [JSON.stringify({ revision: 4, daily: 10, session: 10 }), settingKey]);
  const same = make(8), callsBefore = calls;
  const duplicates = await Promise.all([executeCountedUsageMock(same, policy, provider, options(days[4])), executeCountedUsageMock(same, policy, provider, options(days[4]))]);
  assert.equal(duplicates.filter(item => item.duplicate).length, 1); assert.equal(calls, callsBefore + 1);
  await assert.rejects(executeCountedUsageMock(same, async () => ({ sessionId: sessionId + 1 }), provider, options(days[4])), /REQUEST_CONFLICT/);
  await direct.execute("UPDATE system_settings SET setting_value=? WHERE setting_key=?", [JSON.stringify({ revision: 5, daily: 0, session: 10 }), settingKey]);
  await assert.rejects(executeCountedUsageMock(make(9), policy, provider, options(days[4])), /DAILY_QUESTION_LIMIT/);
  await direct.beginTransaction();
  try {
    await direct.execute("UPDATE system_settings SET setting_value=? WHERE setting_key=?", [JSON.stringify({ revision: 6, daily: 0, session: 10 }), settingKey]);
    let finished = false;
    const waiting = executeCountedUsageMock(make(10), policy, provider, options(days[4])).finally(() => { finished = true; });
    const outcome = Promise.allSettled([waiting]);
    await new Promise(resolve => setTimeout(resolve, 150)); assert.equal(finished, false);
    await direct.commit();
    const [blocked] = await outcome; assert.equal(blocked.status, "rejected"); assert.match(String(blocked.reason), /DAILY_QUESTION_LIMIT/);
  } catch (error) { await direct.rollback(); throw error; }
  await assert.rejects(executeCountedUsageMock(make(11), policy, provider, { ...options(days[4]), recheck: async connection => {
    await connection.query("SELECT 1"); throw Error("MODEL_POLICY_CHANGED");
  } }), /MODEL_POLICY_CHANGED/);
  const [rejectedRequest] = await direct.execute("SELECT request_id FROM ai_usage_requests WHERE request_id=?", [ids[11]]); assert.equal(rejectedRequest.length, 0);
  await direct.execute("UPDATE system_settings SET setting_value=? WHERE setting_key=?", [JSON.stringify({ revision: 7, daily: 10, session: 10 }), settingKey]);
  const [[dailyBefore]] = await direct.execute("SELECT call_count FROM ai_question_daily_counts WHERE seoul_day=?", [days[4]]);
  const [[sessionBefore]] = await direct.execute("SELECT call_count FROM ai_question_session_counts WHERE session_id=?", [sessionId]);
  await assert.rejects(executeCountedUsageMock(make(11), policy, provider, { ...options(days[4]), afterCounters: async connection => {
    await connection.query("SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='SYNTHETIC_ERROR'");
  } }));
  const [[dailyAfter]] = await direct.execute("SELECT call_count FROM ai_question_daily_counts WHERE seoul_day=?", [days[4]]);
  const [[sessionAfter]] = await direct.execute("SELECT call_count FROM ai_question_session_counts WHERE session_id=?", [sessionId]);
  assert.equal(dailyAfter.call_count, dailyBefore.call_count); assert.equal(sessionAfter.call_count, sessionBefore.call_count);
  assert.equal((await direct.execute("SELECT request_id FROM ai_usage_requests WHERE request_id=?", [ids[11]]))[0].length, 0);
  const [explain] = await direct.execute("EXPLAIN SELECT call_count FROM ai_question_daily_counts WHERE seoul_day=?", [days[0]]); assert.equal(explain[0].key, "PRIMARY");
  console.log("PASS independent DB daily race, duplicate, session rollback, unknown response, auth failure, day change and primary index");
} finally {
  if (ready) {
    await direct.query("DELETE FROM ai_usage_requests WHERE request_id IN (?)", [ids]);
    await direct.execute("DELETE FROM system_settings WHERE setting_key=?", [settingKey]);
    await direct.query("DELETE FROM ai_question_daily_counts WHERE seoul_day IN (?)", [days]);
    await direct.execute("DELETE FROM ai_question_session_counts WHERE session_id=?", [sessionId]);
    assert.deepEqual(await snapshot(), before);
    console.log("PASS synthetic rows removed and protected tables unchanged");
  }
  if (appPool) await appPool.end();
  await direct.end();
}
