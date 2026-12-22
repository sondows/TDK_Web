import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
process.env.NODE_ENV = "test";
const direct = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
const ids = Array.from({ length: 4 }, () => `s1_${randomUUID()}`);
const protectedTables = ["ai_models", "ai_model_prices", "system_settings", "audit_logs", "ai_budget_periods", "ai_cost_reservations", "ai_dispatch_requests"];
let pool, fixtureReady = false;
async function snapshot() {
  const result = {};
  for (const table of protectedTables) {
    const [rows] = await direct.query(`SELECT * FROM \`${table}\``);
    result[table] = createHash("sha256").update(JSON.stringify(rows.map(row => JSON.stringify(row)).sort())).digest("hex");
  }
  return result;
}
try {
  const [[db]] = await direct.query("SELECT DATABASE() AS name"); assert.equal(db.name, "TDK_POS_TEST");
  const [present] = await direct.query("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='ai_usage_requests'");
  const before = await snapshot();
  const migration = await readFile(new URL("../db-migrations/20261221_ai_usage_requests.sql", import.meta.url), "utf8");
  if (!present.length) await direct.query(migration);
  const [columns] = await direct.query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='ai_usage_requests' ORDER BY ORDINAL_POSITION");
  const expectedColumns = ["request_id", "idempotency_hash", "subject_hash", "fingerprint", "model_id", "purpose", "price_version", "state", "input_tokens", "cached_input_tokens", "output_tokens", "reasoning_tokens", "usage_confirmed", "created_at", "completed_at"];
  const actualColumns = columns.map(x => x.COLUMN_NAME);
  if (actualColumns.includes("access_type")) expectedColumns.push("access_type");
  assert.deepEqual(actualColumns, expectedColumns);
  const [occupied] = await direct.query("SELECT request_id FROM ai_usage_requests WHERE request_id IN (?)", [ids]); assert.equal(occupied.length, 0);
  fixtureReady = true;
  const { pool: appPool } = await import("../src/db/index.ts"); pool = appPool;
  assert.equal((await pool.query("SELECT DATABASE() name"))[0][0].name, "TDK_POS_TEST");
  const { executeUsageMock } = await import("../src/lib/ai-usage-mock.ts");
  const digest = () => randomBytes(32).toString("hex");
  const base = { requestId: ids[0], subjectHash: digest(), idempotencyHash: digest(), requestDigest: digest(), purpose: "ORDER", modelId: "synthetic-model", priceVersion: 71, inputTokenBound: 100, outputTokenBound: 100 };
  let calls = 0;
  const provider = async () => { calls++; await new Promise(resolve => setTimeout(resolve, 100)); return { success: true, usage: { inputTokens: 12, cachedInputTokens: 2, outputTokens: 5, reasoningTokens: 1 } }; };
  const results = await Promise.all([executeUsageMock(base, provider), executeUsageMock(base, provider)]);
  assert.equal(calls, 1); assert.equal(results.filter(x => x.duplicate).length, 1);
  await assert.rejects(executeUsageMock({ ...base, requestDigest: digest() }, provider), /REQUEST_CONFLICT/);
  await assert.rejects(executeUsageMock({ ...base, idempotencyHash: digest() }, provider), /REQUEST_CONFLICT/);
  assert.equal((await executeUsageMock(base, provider)).duplicate, true); assert.equal(calls, 1);
  const [success] = await direct.execute("SELECT state,price_version,input_tokens,cached_input_tokens,output_tokens,reasoning_tokens,usage_confirmed FROM ai_usage_requests WHERE request_id=?", [ids[0]]);
  assert.deepEqual(Object.values(success[0]), ["SUCCEEDED", 71, 12, 2, 5, 1, 1]);
  const request = i => ({ ...base, requestId: ids[i], idempotencyHash: digest(), requestDigest: digest() });
  await executeUsageMock(request(1), async () => ({ success: true, usage: null }));
  await executeUsageMock(request(2), async () => ({ success: false, usage: null }));
  const uncertain = request(3);
  await executeUsageMock(uncertain, async () => { throw new Error("network"); });
  assert.equal((await executeUsageMock(uncertain, provider)).state, "UNKNOWN"); assert.equal(calls, 1);
  const [others] = await direct.query("SELECT state,usage_confirmed,input_tokens FROM ai_usage_requests WHERE request_id IN (?) ORDER BY request_id", [ids.slice(1)]);
  assert.deepEqual(others.map(row => row.state).sort(), ["FAILED", "SUCCEEDED", "UNKNOWN"]);
  assert.ok(others.every(row => row.usage_confirmed === 0 && row.input_tokens === null));
  console.log("PASS: independent DB requests, duplicate prevention, unknown usage and mock provider");
  await direct.query("DELETE FROM ai_usage_requests WHERE request_id IN (?)", [ids]);
  const [left] = await direct.query("SELECT request_id FROM ai_usage_requests WHERE request_id IN (?)", [ids]); assert.equal(left.length, 0);
  assert.deepEqual(await snapshot(), before);
  console.log("PASS: synthetic rows removed and protected tables unchanged");
} finally {
  if (fixtureReady) await direct.query("DELETE FROM ai_usage_requests WHERE request_id IN (?)", [ids]);
  if (pool) await pool.end();
  await direct.end();
}
