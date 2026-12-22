import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { register } from "node:module";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import "next/dist/server/node-environment-baseline.js";
import { createRequestStoreForAPI } from "next/dist/server/async-storage/request-store.js";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external.js";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external.js";
import { NextRequest } from "next/server.js";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
process.env.NODE_ENV = "test";
const options = { host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 };
const direct = await mysql.createConnection(options);
const pool = mysql.createPool({ ...options, connectionLimit: 1 });
const isolated = ["system_settings", "staff", "staff_sessions", "program_trust_tokens", "admin_security_owners",
  "qr_sessions", "qr_visit_sessions", "dining_tables", "qr_codes", "qr_table_links", "table_sessions",
  "ai_models", "ai_model_prices", "ai_model_price_reviews", "ai_model_discoveries", "ai_model_discovery_snapshots",
  "audit_logs", "ai_assistant_policy", "ai_access_question_counts", "ai_usage_requests", "ai_conversation_turns"];
const protectedTables = [...isolated, "ai_cost_reservations", "ai_dispatch_requests", "ai_question_daily_counts",
  "ai_question_session_counts", "menus", "ai_knowledge_entries"];
const hash = value => createHash("sha256").update(value).digest("hex");
async function snapshot() {
  const result = {};
  for (const table of protectedTables) {
    const [rows] = await direct.query(`SELECT * FROM \`${table}\``);
    result[table] = hash(JSON.stringify(rows.map(row => JSON.stringify(row)).sort()));
  }
  return result;
}
const token = () => randomBytes(32).toString("base64url");
const url = new URL("https://example.test/api/ai/mock");
const request = cookie => new NextRequest(url, { method: "POST", headers: {
  cookie, host: url.host, origin: url.origin, "x-tdk-verified-https": "1",
} });
const withRequest = (req, fn) => workAsyncStorage.run({ route: url.pathname }, () =>
  workUnitAsyncStorage.run(createRequestStoreForAPI(req, url), fn));
let before;
try {
  assert.equal((await direct.query("SELECT DATABASE() AS name"))[0][0].name, "TDK_POS_TEST");
  before = await snapshot();
  const [selected] = await direct.query("SELECT setting_key,setting_value FROM system_settings WHERE setting_key IN ('ai_assistant_v1_orderModel','ai_assistant_v1_translationModel')");
  console.log("Stored model selections:", JSON.stringify(selected.map(row => [row.setting_key, JSON.parse(row.setting_value)])));
  const connection = await pool.getConnection();
  try {
    assert.equal((await connection.query("SELECT DATABASE() AS name"))[0][0].name, "TDK_POS_TEST");
    for (const table of isolated) {
      await connection.query(`CREATE TEMPORARY TABLE \`s2_${table}\` LIKE \`${table}\``);
      await connection.query(`ALTER TABLE \`s2_${table}\` RENAME TO \`${table}\``);
    }
  } finally { connection.release(); }
  globalThis.__tdkonMysqlPool = pool;
  register("./qr-promotion-test-loader.mjs", import.meta.url);
  const [assistant, management, { db }, schema] = await Promise.all([
    import("../src/lib/ai-assistant-call-mock.ts"), import("../src/lib/ai-model-management.ts"),
    import("../src/db/index.ts"), import("../src/db/schema.ts"),
  ]);
  const modelId = "gpt-6-luna", now = new Date();
  now.setMilliseconds(0);
  const stamp = now.toISOString();
  const write = (sql, args) => pool.execute(sql, args);
  const setting = (key, value) => write("INSERT INTO system_settings(setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)", [key, JSON.stringify(value)]);
  await setting("api_openai_v1_meta", { enabled: true, parts: 1, keyGeneration: 1 });
  await setting("api_openai_v1_connection", { generation: 1, status: "OK", checkedAt: stamp });
  await db.insert(schema.aiModelDiscoverySnapshots).values({ keyGeneration: 1, checkedAt: now, status: "OK" });
  await db.insert(schema.aiModelDiscoveries).values({ keyGeneration: 1, modelId, checkedAt: now });
  await management.registerManagedModel({ modelId, displayName: "Synthetic" }, 1);
  const { priceVersion } = await management.approveManualManagedPrice({
    modelId, revision: 0, currentPriceVersion: null, pendingReviews: [], currency: "USD", unitTokens: 1000000,
    contextProfile: "SHORT_272K", surchargeProfile: "NONE_FOR_REQUEST", boundedRatesVerified: true,
    inputUsd: "0.1", cachedInputUsd: "0.01", cacheStatus: "PRICED", outputUsd: "0.5", serviceTier: "default",
    conditions: "Standard synthetic pricing", sourceUrl: "https://developers.openai.com/api/docs/pricing",
    verifiedAt: "2026-01-01", effectiveFrom: "2026-01-01T00:00:00Z",
  }, 1);
  await management.updateManagedModel({
    modelId, revision: 1, displayName: "Synthetic", notes: "", textVerified: true,
    textSource: "https://developers.openai.com/api/docs/models", textVerifiedAt: "2026-01-01",
    shutdownAt: null, enabled: true, orderEnabled: true, translationEnabled: true,
  }, 1);
  for (const [key, value] of Object.entries({ orderEnabled: true, tableEnabled: true, entranceEnabled: true, translationEnabled: true,
    orderModel: modelId, translationModel: modelId, orderTokens: 700 })) await setting(`ai_assistant_v1_${key}`, value);

  await write("INSERT INTO staff(staff_id,staff_code,name,role,is_active,pos_enabled,hos_enabled,admin_enabled,employee_pin_hash,security_password_hash) VALUES (1,'S2','Synthetic','MANAGER',1,1,1,1,'fixture','fixture')");
  await write("INSERT INTO admin_security_owners(staff_id) VALUES (1)");
  const staffRequests = {};
  for (const [program, type, cookie] of [["POS", "POS", "tdk_pos_session"], ["HOS", "HOS", "tdk_hos_session"], ["ADM", "ADMIN", "tdk_admin_session"]]) {
    const trust = token(), session = (type === "ADMIN" ? "admin." : "") + token();
    const [{ insertId }] = await write("INSERT INTO program_trust_tokens(program,token_hash,enrolled_by_staff_id) VALUES (?,?,1)", [program, hash(trust)]);
    await write("INSERT INTO staff_sessions(staff_id,trust_token_id,session_token_hash,session_type,status,owner_reauthenticated_at) VALUES (1,?,?,?,'ACTIVE',?)", [insertId, hash(session), type, now]);
    staffRequests[program] = request(`${cookie}=${session}; tdk_${program.toLowerCase()}_trust_${insertId}=${trust}`);
  }
  const qrToken = token(), visitor = token();
  const qrReq = request(`tdkon_qr_session=${qrToken}`), externalReq = request(`tdkon_qr_visit=${visitor}`);
  await write("INSERT INTO dining_tables(table_id,table_no,capacity) VALUES (1,'S2',4)");
  await write("INSERT INTO qr_codes(qr_code_id,identifier,management_number,target_type,status,created_by_staff_id,updated_by_staff_id) VALUES (1,'S2-fixture','S2','TABLE_ORDER','IN_USE',1,1)");
  await write("INSERT INTO qr_table_links(qr_code_id,table_id,assigned_by_staff_id) VALUES (1,1,1)");
  await write("INSERT INTO qr_sessions(qr_session_id,table_id,session_id,token_hash) VALUES (1,1,NULL,?)", [hash(qrToken)]);
  await write("INSERT INTO qr_visit_sessions(visitor_id,token_hash,expires_at) VALUES (1,?,DATE_ADD(NOW(),INTERVAL 1 HOUR))", [hash(visitor)]);

  const sent = [];
  const provider = async payload => {
    // The pool has one connection, so this read can only finish after it was returned.
    const [[record]] = await pool.query("SELECT COUNT(*) AS n FROM ai_usage_requests WHERE state='DISPATCHING'");
    assert.equal(record.n, 1);
    sent.push(payload);
    return { success: true, answer: "synthetic answer", usage: { inputTokens: 123, cachedInputTokens: 10, outputTokens: 12, reasoningTokens: 4 } };
  };
  const question = idempotencyKey => ({ idempotencyKey, question: "김치찌개 추천", language: "ko" });
  const table = (input, history) => assistant.executeCustomerAssistantMock(qrReq, input, provider, history);
  const external = input => assistant.executeCustomerAssistantMock(externalReq, input, provider);
  const staffCall = program => withRequest(staffRequests[program], () =>
    assistant.executeStaffAssistantMock(program, staffRequests[program], question(token()), provider));

  assert.equal((await table(question("first-question-01"))).state, "SUCCEEDED");
  assert.equal(sent[0].max_output_tokens, 700);
  assert.equal(sent[0].reasoning.effort, "low");
  assert.equal((await table(question("first-question-01"))).duplicate, true);
  assert.equal(sent.length, 1);
  assert.equal((await table(question("first-question-01"), { owner: { type: "TABLE", subjectId: 1 }, pairs: [{ question: "changed", answer: "changed" }] })).duplicate, true);
  await setting("ai_assistant_v1_orderEnabled", false);
  assert.equal((await table(question("first-question-01"))).duplicate, true);
  await setting("ai_assistant_v1_orderEnabled", true);
  await assert.rejects(table({ ...question("first-question-01"), question: "different" }), /REQUEST_CONFLICT/);
  await assert.rejects(external(question("first-question-01")), /REQUEST_CONFLICT/);
  assert.equal(sent.length, 1);
  const pairs = Array.from({ length: 7 }, (_, i) => ({ question: `Q${i}`, answer: `A${i}` }));
  await table(question(token()), { owner: { type: "TABLE", subjectId: 1 }, pairs });
  assert.deepEqual(JSON.parse(sent.at(-1).input).history.map(item => item.question), ["Q2","Q3","Q4","Q5","Q6"]);
  await table(question(token()), { owner: { type: "EXTERNAL", subjectId: 1 }, pairs });
  assert.equal(JSON.parse(sent.at(-1).input).history, undefined);
  await external({ ...question(token()), accessType: "STAFF", subjectId: 999 });
  await staffCall("POS");
  await staffCall("HOS");
  assert.equal(sent.at(-1).max_output_tokens, 1000);
  assert.match(sent.at(-1).instructions, /직원의 업무/);
  await withRequest(staffRequests.ADM, () => assistant.executeSelectedModelTestMock(staffRequests.ADM, token(), provider));
  assert.equal(sent.at(-1).input, "OK");
  const totals = async () => (await pool.query("SELECT access_type,subject_id,call_count FROM ai_access_question_counts ORDER BY access_type"))[0];
  assert.deepEqual((await totals()).map(row => [row.access_type, row.subject_id, row.call_count]), [["TABLE",1,3],["EXTERNAL",1,1],["STAFF",1,2]]);
  const [usage] = await pool.query("SELECT price_version,state,input_tokens,reasoning_tokens,usage_confirmed,provider_kind FROM ai_usage_requests");
  assert.equal(usage.length, 7);
  assert.ok(usage.every(row => row.price_version === priceVersion && row.state === "SUCCEEDED" && row.input_tokens === 123 && row.reasoning_tokens === 4 && row.usage_confirmed === 1 && row.provider_kind === "MOCK"));

  const kept = await totals();
  await assert.rejects(assistant.executeCustomerAssistantMock(request("tdkon_qr_session=invalid"), question(token()), provider), /AI_AUTH_REQUIRED/);
  await assert.rejects(withRequest(qrReq, () => assistant.executeStaffAssistantMock("POS", qrReq, question(token()), provider)), /AI_AUTH_REQUIRED/);
  await assert.rejects(withRequest(qrReq, () => assistant.executeSelectedModelTestMock(qrReq, token(), provider)), /ADMIN_AUTH_REQUIRED/);
  await assert.rejects(table({ ...question(token()), question: "가".repeat(501) }), /QUESTION_TOO_LONG/);
  await setting("ai_assistant_v1_translationEnabled", false);
  await assert.rejects(staffCall("POS"), /AI_PURPOSE_DISABLED/);
  await write("UPDATE ai_models SET order_enabled=0");
  await assert.rejects(table(question(token())), /AI_MODEL_INELIGIBLE/);
  await write("UPDATE ai_models SET order_enabled=1");
  // Revoke the verified visitor on the same isolated connection after preparation
  // and immediately before the counter transaction obtains the connection.
  const originalGetConnection = pool.getConnection;
  let acquisitions = 0;
  pool.getConnection = async function () {
    const connection = await originalGetConnection.call(this);
    if (++acquisitions === 2) {
      try { await connection.execute("UPDATE qr_visit_sessions SET revoked_at=NOW() WHERE visitor_id=1"); }
      catch (error) { connection.release(); throw error; }
    }
    return connection;
  };
  try {
    await assert.rejects(external(question(token())), /AI_AUTH_REQUIRED/);
    assert.equal(acquisitions, 2);
  } finally { pool.getConnection = originalGetConnection; }
  await write("UPDATE qr_visit_sessions SET revoked_at=NULL WHERE visitor_id=1");
  await write("UPDATE staff_sessions SET owner_reauthenticated_at=NULL WHERE session_type='ADMIN'");
  await assert.rejects(withRequest(staffRequests.ADM, () => assistant.executeSelectedModelTestMock(staffRequests.ADM, token(), provider)), /ADMIN_AUTH_REQUIRED/);
  assert.equal((await pool.query("SELECT COUNT(*) AS n FROM table_sessions"))[0][0].n, 0);
  assert.equal(sent.length, 7);
  assert.deepEqual(await totals(), kept);

  const { getAssistantPolicy, saveAssistantPolicy } = await import("../src/lib/ai-assistant-policy.ts");
  let policy = await getAssistantPolicy();
  await saveAssistantPolicy({ ...policy, tableUnlimited: false, tableLimit: 3, maxOutputTokens: 600 }, 1);
  await assert.rejects(table(question(token())), /ACCESS_QUESTION_LIMIT/);
  await external(question(token()));
  assert.equal(sent.at(-1).max_output_tokens, 600);
  const countsAfterOutputOverride = await totals();
  policy = await getAssistantPolicy();
  await saveAssistantPolicy({ ...policy, maxInputBytes: 1024 }, 1);
  await assert.rejects(external(question(token())), /AI_CONTEXT_TOO_LARGE/);
  assert.deepEqual(await totals(), countsAfterOutputOverride);
  assert.equal((await pool.query("SELECT COUNT(*) AS n FROM ai_usage_requests"))[0][0].n, 8);
  policy = await getAssistantPolicy();
  await saveAssistantPolicy({ ...policy, tableUnlimited: true, maxInputBytes: 200000 }, 1);
  const conversationId = "test-conversation-0001";
  const conversation = i => ({ ...question(`conversation-key-${String(i).padStart(4, "0")}`), conversationId, question: `Question ${i}` });
  for (let i = 0; i < 6; i++) {
    const result = await table(conversation(i));
    assert.equal(result.answer, "synthetic answer");
  }
  assert.deepEqual(JSON.parse(sent.at(-1).input).history.map(pair => pair.question), ["Question 0", "Question 1", "Question 2", "Question 3", "Question 4"]);
  const beforeRepeat = sent.length;
  assert.equal((await table(conversation(0))).answer, "synthetic answer");
  assert.equal(sent.length, beforeRepeat);
  assert.equal((await pool.query("SELECT COUNT(*) AS n FROM ai_conversation_turns"))[0][0].n, 6);
  let startProvider, finishProvider;
  const started = new Promise(resolve => { startProvider = resolve; });
  const finish = new Promise(resolve => { finishProvider = resolve; });
  let concurrentCalls = 0;
  const concurrentInput = { ...conversation(8), idempotencyKey: "concurrent-key-00001" };
  const pausedProvider = async () => { concurrentCalls++; startProvider(); await finish; return { success: true, usage: null, answer: "concurrent answer" }; };
  const first = assistant.executeCustomerAssistantMock(qrReq, concurrentInput, pausedProvider);
  await started;
  assert.equal((await assistant.executeCustomerAssistantMock(qrReq, concurrentInput, pausedProvider)).state, "DISPATCHING");
  finishProvider();
  assert.equal((await first).answer, "concurrent answer");
  assert.equal(concurrentCalls, 1);
  const failedInput = { ...conversation(7), idempotencyKey: "storage-failure-0001" };
  let failureCalls = 0;
  await assert.rejects(assistant.executeCustomerAssistantMock(qrReq, failedInput, async () => { failureCalls++; return { success: true, usage: null, answer: "" }; }), /INVALID_CONVERSATION/);
  assert.equal((await table(failedInput)).state, "DISPATCHING");
  assert.equal(failureCalls, 1);
  assert.equal(sent.length, beforeRepeat);
  console.log("PASS real TEST DB authentication, scoped history, purpose/model gates, output and request bounds, counts, duplicate and usage");
} catch (error) {
  if (error?.cause?.code) throw new Error(`TEST DB query failed: ${error.cause.code} (${error.cause.errno})`);
  throw error;
} finally {
  await pool.end();
  delete globalThis.__tdkonMysqlPool;
  try {
    if (before) {
      assert.deepEqual(await snapshot(), before);
      console.log("PASS connection-local fixtures removed and protected TEST DB hashes unchanged");
    }
  } finally { await direct.end(); }
}
