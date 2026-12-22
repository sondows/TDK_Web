import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const direct = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
const suffix = randomBytes(8).toString("hex");
const key = `test_question_${suffix}`, action = `TEST_Q_${suffix}`;
globalThis.__questionTestKey = key; globalThis.__questionTestAction = action;
let pool, ready = false, before;
const tables = ["system_settings", "audit_logs", "ai_models", "ai_model_prices", "ai_cost_reservations", "ai_dispatch_requests"];
async function snapshot() {
  const result = {};
  for (const table of tables) { const [rows] = await direct.query(`SELECT * FROM \`${table}\``); result[table] = createHash("sha256").update(JSON.stringify(rows.map(row => JSON.stringify(row)).sort())).digest("hex"); }
  return result;
}
try {
  assert.equal((await direct.query("SELECT DATABASE() AS name"))[0][0].name, "TDK_POS_TEST");
  before = await snapshot();
  const [occupied] = await direct.execute("SELECT setting_key FROM system_settings WHERE setting_key=?", [key]);
  const [audit] = await direct.execute("SELECT audit_log_id FROM audit_logs WHERE action_type=?", [action]);
  assert.equal(occupied.length + audit.length, 0);
  const [[staff]] = await direct.query("SELECT staff_id FROM staff ORDER BY staff_id LIMIT 1"); assert.ok(staff?.staff_id);
  ready = true;
  const { pool: appPool } = await import("../src/db/index.ts"); pool = appPool;
  assert.equal((await pool.query("SELECT DATABASE() name"))[0][0].name, "TDK_POS_TEST");
  const service = await import("../src/lib/ai-question-limits.ts");
  assert.deepEqual(await service.getQuestionLimits(), { revision: 0, daily: null, session: null });
  await service.saveQuestionLimits({ revision: 0, daily: 0, session: 20 }, Number(staff.staff_id));
  assert.deepEqual(await service.getQuestionLimits(), { revision: 1, daily: 0, session: 20 });
  await assert.rejects(service.saveQuestionLimits({ revision: 0, daily: 5, session: 20 }, Number(staff.staff_id)), /QUESTION_LIMIT_CONFLICT/);
  const bad = await import("../src/lib/ai-question-limits.ts?bad=1");
  await assert.rejects(bad.saveQuestionLimits({ revision: 1, daily: 9, session: 20 }, Number(staff.staff_id)));
  assert.deepEqual(await service.getQuestionLimits(), { revision: 1, daily: 0, session: 20 });
  const race = await Promise.allSettled([service.saveQuestionLimits({ revision: 1, daily: 5, session: 20 }, Number(staff.staff_id)), service.saveQuestionLimits({ revision: 1, daily: 6, session: 20 }, Number(staff.staff_id))]);
  assert.equal(race.filter(x => x.status === "fulfilled").length, 1);
  assert.match(String(race.find(x => x.status === "rejected").reason), /QUESTION_LIMIT_CONFLICT/);
  const [logs] = await direct.execute("SELECT audit_log_id FROM audit_logs WHERE action_type=?", [action]); assert.equal(logs.length, 2);
  console.log("PASS TEST DB isolated settings, revision race and audit failure rollback");
} finally {
  if (ready) {
    await direct.execute("DELETE FROM audit_logs WHERE action_type=?", [action]);
    await direct.execute("DELETE FROM system_settings WHERE setting_key=?", [key]);
    assert.deepEqual(await snapshot(), before);
    console.log("PASS synthetic settings and audit rows removed; protected hashes unchanged");
  }
  if (pool) await pool.end();
  await direct.end();
}
