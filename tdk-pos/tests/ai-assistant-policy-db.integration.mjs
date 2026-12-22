import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const direct = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
let injectAuditError = false, before;
const tables = ["ai_assistant_policy", "system_settings", "audit_logs", "ai_models", "ai_model_prices"];
async function snapshot() {
  const result = {};
  for (const table of tables) { const [rows] = await direct.query(`SELECT * FROM \`${table}\``); result[table] = createHash("sha256").update(JSON.stringify(rows.map(row => JSON.stringify(row)).sort())).digest("hex"); }
  return result;
}
const connection = { beginTransaction: () => direct.beginTransaction(), commit: async () => {}, rollback: () => direct.rollback(), release: () => {}, query: (...args) => direct.query(...args),
  execute: async (...args) => { if (injectAuditError && String(args[0]).startsWith("INSERT INTO audit_logs")) return direct.query("SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='SYNTHETIC_ERROR'"); return direct.execute(...args); } };
globalThis.__tdkonMysqlPool = { query: (...args) => direct.query(...args), execute: (...args) => direct.execute(...args), getConnection: async () => connection };
try {
  assert.equal((await direct.query("SELECT DATABASE() name"))[0][0].name, "TDK_POS_TEST");
  const [existing] = await direct.query("SELECT policy_id FROM ai_assistant_policy WHERE policy_id=1"); assert.equal(existing.length, 0, "Existing policy must not be changed by this test");
  before = await snapshot();
  const [[staff]] = await direct.query("SELECT staff_id FROM staff ORDER BY staff_id LIMIT 1"); assert.ok(staff?.staff_id);
  const [[auditBefore]] = await direct.query("SELECT COUNT(*) AS n FROM audit_logs WHERE action_type='AI_ASSISTANT_POLICY_UPDATE'");
  const { getAssistantPolicy, saveAssistantPolicy } = await import("../src/lib/ai-assistant-policy.ts");
  const defaults = await getAssistantPolicy(); assert.deepEqual([defaults.tableLimit, defaults.externalLimit, defaults.staffDailyLimit], [20, 10, 50]);
  assert.deepEqual([defaults.tableUnlimited, defaults.externalUnlimited, defaults.staffUnlimited], [true, true, true]);
  assert.deepEqual([defaults.maxQuestionChars, defaults.historyPairs, defaults.maxInputBytes, defaults.maxOutputTokens], [500, 5, 200000, 1000]);
  await saveAssistantPolicy({ ...defaults, tableLimit: 7, tableUnlimited: false, staffUnlimited: false, staffDailyLimit: 5, maxQuestionChars: 400, historyPairs: 3, maxInputBytes: 50000, maxOutputTokens: 700 }, Number(staff.staff_id));
  const saved = await getAssistantPolicy(); assert.equal(saved.revision, 1); assert.equal(saved.tableLimit, 7); assert.equal(saved.tableUnlimited, false); assert.equal(saved.externalUnlimited, true); assert.equal(saved.staffDailyLimit, 5);
  assert.deepEqual([saved.maxQuestionChars, saved.historyPairs, saved.maxInputBytes, saved.maxOutputTokens], [400, 3, 50000, 700]);
  const [[auditAfter]] = await direct.query("SELECT COUNT(*) AS n FROM audit_logs WHERE action_type='AI_ASSISTANT_POLICY_UPDATE'"); assert.equal(Number(auditAfter.n), Number(auditBefore.n) + 1);
  await direct.query("UPDATE ai_assistant_policy SET staff_unlimited=1,staff_daily_limit=NULL WHERE policy_id=1");
  assert.equal((await getAssistantPolicy()).staffDailyLimit, 50);
  assert.equal((await direct.query("SELECT staff_daily_limit FROM ai_assistant_policy WHERE policy_id=1"))[0][0].staff_daily_limit, null);
  await direct.rollback();
  assert.deepEqual(await snapshot(), before);
  injectAuditError = true;
  await assert.rejects(saveAssistantPolicy({ ...defaults, tableLimit: 8 }, Number(staff.staff_id)));
  assert.deepEqual(await snapshot(), before);
  console.log("PASS TEST DB SQL settings save, audit failure rollback and protected hashes (commit intentionally rolled back)");
} finally {
  await direct.rollback().catch(() => {});
  delete globalThis.__tdkonMysqlPool;
  await direct.end();
}
