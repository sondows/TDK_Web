import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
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
assert.notEqual(process.env.AI_ASSISTANT_PAID_TEST_ENABLED,"true");
const options = { host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 };
const direct = await mysql.createConnection(options);
const pool = mysql.createPool({ ...options, connectionLimit: 1 });
const hash = value => createHash("sha256").update(value).digest("hex");
const token = () => randomBytes(32).toString("base64url");
const suffix = randomBytes(6).toString("hex");
const modelId = "gpt-6-luna";
// The shared configuration is disabled. Only singleton configuration and its
// existing catalog are shadowed on the test connection. All access, request,
// counter and conversation rows below are committed to the real tables.
const isolated = ["system_settings", "ai_models", "ai_model_prices", "ai_model_price_reviews",
  "ai_model_discoveries", "ai_model_discovery_snapshots", "audit_logs"];
const protectedTables = [...isolated, "staff", "staff_sessions", "program_trust_tokens", "admin_security_owners",
  "qr_sessions", "qr_visit_sessions", "dining_tables", "qr_codes", "qr_table_links", "table_sessions",
  "ai_assistant_policy", "ai_access_question_counts", "ai_usage_requests", "ai_conversation_turns",
  "ai_cost_reservations", "ai_dispatch_requests", "ai_question_daily_counts", "ai_question_session_counts", "menus", "ai_knowledge_entries"];
async function snapshot() {
  const result = {};
  for (const table of protectedTables) {
    const [rows] = await direct.query(`SELECT * FROM \`${table}\``);
    result[table] = hash(JSON.stringify(rows.map(row => JSON.stringify(row)).sort()));
  }
  return result;
}
const cleanup = [];
const requestIds = new Set();
let before;
const originalFetch = globalThis.fetch;
// No network request can leave this process, including if an assertion fails.
globalThis.fetch = async () => { throw new Error("UNEXPECTED_EXTERNAL_CALL"); };
const url = new URL("https://example.test/api/admin/ai/settings/test");
const request = (cookie, body, origin = url.origin) => new NextRequest(url, { method: "POST", headers: {
  cookie, host: url.host, origin, "x-tdk-verified-https": "1", "content-type": "application/json",
}, ...(body ? { body: JSON.stringify(body) } : {}) });
const withRequest = (req, fn) => workAsyncStorage.run({ route: url.pathname }, () =>
  workUnitAsyncStorage.run(createRequestStoreForAPI(req, url), fn));
const fixture = async (sql, args, table, column) => {
  const [{ insertId }] = await direct.execute(sql, args);
  assert.ok(insertId);
  cleanup.unshift([ `DELETE FROM \`${table}\` WHERE \`${column}\`=?`, [insertId]]);
  return insertId;
};
const question = (text, conversationId) => {
  const idempotencyKey = randomUUID();
  requestIds.add(`assistant_${hash(idempotencyKey)}`);
  return { question: text, language: "ko", idempotencyKey, ...(conversationId ? { conversationId } : {}) };
};
try {
  assert.equal((await direct.query("SELECT DATABASE() name"))[0][0].name,"TDK_POS_TEST");
  before = await snapshot();
  const [configuration] = await direct.query("SELECT setting_key,setting_value FROM system_settings WHERE setting_key IN ('api_openai_v1_meta','ai_assistant_v1_orderModel','ai_assistant_v1_translationModel')");
  const values = new Map(configuration.map(row => [row.setting_key,JSON.parse(row.setting_value)]));
  assert.ok(!values.get("api_openai_v1_meta")?.enabled && !values.get("api_openai_v1_meta")?.parts);
  assert.ok(!values.get("ai_assistant_v1_orderModel") && !values.get("ai_assistant_v1_translationModel"));
  const connection = await pool.getConnection();
  try {
    assert.equal((await connection.query("SELECT DATABASE() name"))[0][0].name,"TDK_POS_TEST");
    for (const table of isolated) {
      await connection.query(`CREATE TEMPORARY TABLE \`s3_${table}\` LIKE \`${table}\``);
      await connection.query(`ALTER TABLE \`s3_${table}\` RENAME TO \`${table}\``);
    }
  } finally { connection.release(); }
  globalThis.__tdkonMysqlPool = pool;
  register("./qr-promotion-test-loader.mjs", import.meta.url);
  const [assistant, management, {db}, schema, route] = await Promise.all([
    import("../src/lib/ai-assistant-call-mock.ts"), import("../src/lib/ai-model-management.ts"),
    import("../src/db/index.ts"), import("../src/db/schema.ts"),
    import("../src/app/api/admin/ai/settings/test/route.ts"),
  ]);
  const now = new Date(); now.setMilliseconds(0);
  const staffId = await fixture("INSERT INTO staff(staff_code,name,role,is_active,pos_enabled,hos_enabled,admin_enabled,employee_pin_hash,security_password_hash) VALUES (?,?,'MANAGER',1,1,1,1,'fixture','fixture')",
    [`S3-${suffix}`, "Synthetic assistant test"], "staff", "staff_id");
  await direct.execute("INSERT INTO admin_security_owners(staff_id) VALUES (?)",[staffId]);
  cleanup.unshift(["DELETE FROM admin_security_owners WHERE staff_id=?",[staffId]]);
  const staffCookies = {};
  for (const [program, type, cookie] of [["POS","POS","tdk_pos_session"],["HOS","HOS","tdk_hos_session"],["ADM","ADMIN","tdk_admin_session"]]) {
    const trust = token(), session = (type === "ADMIN" ? "admin." : "") + token();
    const trustId = await fixture("INSERT INTO program_trust_tokens(program,token_hash,enrolled_by_staff_id) VALUES (?,?,?)",
      [program,hash(trust),staffId],"program_trust_tokens","token_id");
    await fixture("INSERT INTO staff_sessions(staff_id,trust_token_id,session_token_hash,session_type,status,owner_reauthenticated_at) VALUES (?,?,?,?,'ACTIVE',?)",
      [staffId,trustId,hash(session),type,now],"staff_sessions","staff_session_id");
    staffCookies[program] = `${cookie}=${session}; tdk_${program.toLowerCase()}_trust_${trustId}=${trust}`;
  }
  const qrToken = token(), visitor = token();
  const tableId = await fixture("INSERT INTO dining_tables(table_no,capacity) VALUES (?,4)",[`S3-${suffix}`],"dining_tables","table_id");
  const qrId = await fixture("INSERT INTO qr_codes(identifier,management_number,target_type,status,created_by_staff_id,updated_by_staff_id) VALUES (?,?,'TABLE_ORDER','IN_USE',?,?)",
    [`s3${suffix}`,`S3-${suffix}`,staffId,staffId],"qr_codes","qr_code_id");
  await direct.execute("INSERT INTO qr_table_links(qr_code_id,table_id,assigned_by_staff_id) VALUES (?,?,?)",[qrId,tableId,staffId]);
  cleanup.unshift(["DELETE FROM qr_table_links WHERE qr_code_id=?",[qrId]]);
  const qrSessionId = await fixture("INSERT INTO qr_sessions(table_id,session_id,token_hash) VALUES (?,NULL,?)",[tableId,hash(qrToken)],"qr_sessions","qr_session_id");
  const visitorId = await fixture("INSERT INTO qr_visit_sessions(token_hash,expires_at) VALUES (?,DATE_ADD(NOW(),INTERVAL 1 HOUR))",[hash(visitor)],"qr_visit_sessions","visitor_id");
  const subjects = [["TABLE",qrSessionId],["EXTERNAL",visitorId],["STAFF",staffId]];
  for (const [type,id] of subjects) {
    assert.equal((await direct.execute("SELECT COUNT(*) n FROM ai_access_question_counts WHERE access_type=? AND subject_id=?",[type,id]))[0][0].n,0);
    cleanup.unshift(["DELETE FROM ai_access_question_counts WHERE access_type=? AND subject_id=?",[type,id]]);
  }
  const qrReq = request(`tdkon_qr_session=${qrToken}`), externalReq = request(`tdkon_qr_visit=${visitor}`);
  const admInput = question("OK");
  const blockedReq = request(staffCookies.ADM,admInput);
  const blocked = await withRequest(blockedReq,()=>route.POST(blockedReq));
  assert.equal(blocked.status,400);
  assert.match((await blocked.json()).message,/승인되지/);
  const insecureReq = new NextRequest("http://localhost:3000/api/admin/ai/settings/test", { method:"POST", headers:{cookie:staffCookies.ADM,origin:"http://localhost:3000","x-tdk-local-dev":"1","content-type":"application/json"},body:JSON.stringify(admInput) });
  const insecure = await withRequest(insecureReq,()=>route.POST(insecureReq));
  assert.equal(insecure.status,403);
  await assert.rejects(assistant.executeCustomerAssistant(qrReq,question("blocked")),/AI_PURPOSE_DISABLED/);
  if (process.argv.includes("--verify-local-adm")) {
    const base = new URL("http://localhost:3000");
    const local = (path, options={}) => originalFetch(new URL(path,base),{...options,signal:AbortSignal.timeout(15000),redirect:"error",
      headers:{cookie:staffCookies.ADM,...options.headers}});
    const health = await local("/api/db-test");
    assert.equal((await health.json()).result[0].database_name,"TDK_POS_TEST");
    const responses = await Promise.all(["/api/admin/ai/settings","/api/admin/ai/assistant-policy","/api/admin/ai/costs?view=usage","/api/admin/security/openai"].map(path=>local(path)));
    for(const response of responses)assert.equal(response.status,200);
    const [settings,policy,usage,api] = await Promise.all(responses.map(response=>response.json()));
    assert.equal(settings.paidModelTestEnabled,false);
    assert.equal(settings.apiReady,false);
    assert.equal(settings.settings.orderModel,null);
    assert.equal(settings.settings.translationModel,null);
    assert.equal(settings.orderAvailable,false);
    assert.equal(settings.translationAvailable,false);
    assert.equal(policy.enforcement,"NOT_ENFORCED");
    assert.equal(usage.success,true);
    assert.equal(api.configured,false);
    const denied = await local("/api/admin/ai/settings/test",{method:"POST",headers:{origin:base.origin,"content-type":"application/json"},
      body:JSON.stringify(question("Local blocked model test"))});
    assert.ok([400,403].includes(denied.status));
    assert.match((await denied.json()).message,/승인되지|동일 출처/);
    const insecureProbe = await local("/api/admin/security/openai/test",{method:"POST",headers:{origin:base.origin}});
    assert.equal(insecureProbe.status,403);
    console.log("PASS existing TEST server OWNER settings, policy, cost, key state, paid POST and insecure model-list denial; encryption master configured:",Boolean(api.masterKeyConfigured));
  }
  const adminMock = (input, provider) => {
    const req = request(staffCookies.ADM,input);
    return withRequest(req,()=>assistant.executeSelectedModelTestMock(req,input.idempotencyKey,provider));
  };
  const noProvider = async()=>{throw new Error("UNEXPECTED_PROVIDER_CALL");};
  await assert.rejects(adminMock(question("Missing model"),noProvider),/AI_MODEL_MISSING/);
  const setting = (key,value) => pool.execute("INSERT INTO system_settings(setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)",[key,JSON.stringify(value)]);
  await setting("ai_assistant_v1_orderModel",modelId);
  await assert.rejects(adminMock(question("Missing key"),noProvider),/API_ACCESS_UNCONFIRMED/);
  const fakeKey = "synthetic-not-an-openai-key";
  await setting("api_openai_v1_meta",{enabled:true,parts:1,keyGeneration:1,revision:0,suffix:fakeKey.slice(-4)});
  await setting("api_openai_v1_connection",{generation:1,status:"OK",checkedAt:now.toISOString()});
  await db.insert(schema.aiModelDiscoverySnapshots).values({keyGeneration:1,checkedAt:now,status:"OK"});
  await db.insert(schema.aiModelDiscoveries).values({keyGeneration:1,modelId,checkedAt:now});
  await management.registerManagedModel({modelId,displayName:"Synthetic"},staffId);
  await assert.rejects(adminMock(question("Unapproved price"),noProvider),/AI_MODEL_INELIGIBLE/);
  const {priceVersion} = await management.approveManualManagedPrice({
    modelId,revision:0,currentPriceVersion:null,pendingReviews:[],currency:"USD",unitTokens:1000000,
    contextProfile:"SHORT_272K",surchargeProfile:"NONE_FOR_REQUEST",boundedRatesVerified:true,
    inputUsd:"0.1",cachedInputUsd:"0.01",cacheStatus:"PRICED",outputUsd:"0.5",serviceTier:"default",
    conditions:"Standard synthetic pricing",sourceUrl:"https://developers.openai.com/api/docs/pricing",
    verifiedAt:"2026-01-01",effectiveFrom:"2026-01-01T00:00:00Z",
  },staffId);
  await management.updateManagedModel({modelId,revision:1,displayName:"Synthetic",notes:"",textVerified:true,
    textSource:"https://developers.openai.com/api/docs/models",textVerifiedAt:"2026-01-01",shutdownAt:null,
    enabled:true,orderEnabled:true,translationEnabled:true},staffId);
  for (const [key,value] of Object.entries({orderEnabled:true,tableEnabled:true,entranceEnabled:true,translationEnabled:true,
    orderModel:modelId,translationModel:modelId,orderTokens:700})) await setting(`ai_assistant_v1_${key}`,value);
  const {getAssistantPolicy} = await import("../src/lib/ai-assistant-policy.ts");
  const {getAiUsageSummary} = await import("../src/lib/ai-usage-summary.ts");
  const {requestAssistantResponses} = await import("../src/lib/openai-provider.ts");
  const summaryAt = new Date(Date.now()+120000);
  const usageBefore = await getAiUsageSummary(summaryAt);
  const policy = await getAssistantPolicy(700);
  assert.equal(policy.historyPairs,5);
  const conversationId = randomUUID();
  const sent = [];
  const actualUsage = {inputTokens:123,cachedInputTokens:10,outputTokens:12,reasoningTokens:4};
  const record = async input => (await direct.execute("SELECT * FROM ai_usage_requests WHERE request_id=?",
    [`assistant_${hash(input.idempotencyKey)}`]))[0][0];
  const provider = input => async payload => {
    const row = await record(input);
    assert.equal(row.state,"DISPATCHING"); // Independent connection sees the committed request.
    assert.equal(row.price_version,priceVersion);
    assert.equal(row.provider_kind,"MOCK");
    sent.push(payload);
    return {success:true,answer:"synthetic answer",usage:actualUsage};
  };
  const table = (input, reply = provider(input)) => assistant.executeCustomerAssistantMock(qrReq,input,reply);
  const external = input => assistant.executeCustomerAssistantMock(externalReq,input,provider(input));
  const inputs = Array.from({length:6},(_,i)=>question(`Question ${i}`,conversationId));
  for (const input of inputs) assert.equal((await table({...input,accessType:"ADMIN",subjectId:staffId})).answer,"synthetic answer");
  assert.equal((await record(inputs[0])).access_type,"TABLE");
  assert.deepEqual(JSON.parse(sent.at(-1).input).history.map(pair=>pair.question),inputs.slice(0,5).map(input=>input.question));
  assert.equal((await record(inputs[0])).input_tokens,123);
  assert.equal((await record(inputs[0])).reasoning_tokens,4);
  assert.equal((await record(inputs[0])).usage_confirmed,1);
  assert.equal((await table(inputs[0])).answer,"synthetic answer");
  await assert.rejects(table({...inputs[0],question:"Different question"}),/REQUEST_CONFLICT/);
  assert.equal(sent.length,6);
  await assert.rejects(external(inputs[0]),/REQUEST_CONFLICT/);
  await external(question("Other owner",conversationId));
  assert.equal(JSON.parse(sent.at(-1).input).history,undefined);
  const {loadRecentAiTurns} = await import("../src/lib/ai-conversation-store.ts");
  assert.deepEqual((await loadRecentAiTurns({type:"TABLE",subjectId:qrSessionId},conversationId,5)).map(turn=>turn.question),inputs.slice(1).map(input=>input.question));
  const concurrent = question("Concurrent",conversationId);
  let start, release, calls=0;
  const started = new Promise(resolve=>{start=resolve;});
  const finish = new Promise(resolve=>{release=resolve;});
  const once = async payload => {
    calls++;
    assert.deepEqual(JSON.parse(payload.input).history.map(pair=>pair.question),inputs.slice(1).map(input=>input.question));
    assert.equal((await record(concurrent)).state,"DISPATCHING");
    start(); await finish;
    return {success:true,answer:"once",usage:actualUsage};
  };
  const first = table(concurrent,once);
  await started;
  try { assert.equal((await table(concurrent,once)).state,"DISPATCHING"); } finally { release(); }
  assert.equal((await first).answer,"once"); assert.equal(calls,1);
  const unknown = question("Network failure",conversationId);
  assert.equal((await table(unknown,async()=>{throw new Error("synthetic network");})).state,"UNKNOWN");
  assert.equal((await record(unknown)).input_tokens,null);
  const rejected = question("API rejected",conversationId);
  assert.equal((await table(rejected,async()=>({success:false,error:"AUTH_FAILED",usage:null}))).state,"FAILED");
  assert.equal((await record(rejected)).usage_confirmed,0);
  const incomplete = question("Incomplete",conversationId);
  assert.equal((await table(incomplete,async()=>({success:false,error:"OUTPUT_LIMIT_REACHED",responseStatus:"incomplete",usage:actualUsage,answer:"partial"}))).state,"FAILED");
  assert.equal((await record(incomplete)).output_tokens,12);
  assert.equal((await record(incomplete)).usage_confirmed,1);
  const missing = question("Unknown usage",conversationId);
  assert.equal((await table(missing,async()=>({success:true,answer:"without usage",usage:null}))).state,"SUCCEEDED");
  assert.equal((await record(missing)).usage_confirmed,0);
  const storageFailure = question("Storage failure",conversationId);
  let failures=0;
  await assert.rejects(table(storageFailure,async()=>{failures++;return {success:true,answer:"",usage:actualUsage};}),/INVALID_CONVERSATION/);
  assert.equal((await table(storageFailure)).state,"DISPATCHING"); assert.equal(failures,1);
  const [turns] = await direct.execute("SELECT question FROM ai_conversation_turns WHERE owner_type='TABLE' AND owner_id=?",[qrSessionId]);
  assert.equal(turns.length,8);
  const [counts] = await direct.execute("SELECT call_count FROM ai_access_question_counts WHERE access_type='TABLE' AND subject_id=?",[qrSessionId]);
  assert.equal(counts[0].call_count,12);
  await assert.rejects(assistant.executeCustomerAssistantMock(request("tdkon_qr_session=invalid"),question("Auth"),async()=>{throw new Error("must not call");}),/AI_AUTH_REQUIRED/);
  for (const program of ["POS","HOS"]) {
    const req = request(staffCookies[program]), input=question("Staff test");
    assert.equal((await withRequest(req,()=>assistant.executeStaffAssistantMock(program,req,input,provider(input)))).state,"SUCCEEDED");
  }
  await setting("ai_assistant_v1_orderModel",null);
  await assert.rejects(table(question("Missing model")),/AI_MODEL_MISSING/);
  await setting("ai_assistant_v1_orderModel",modelId);
  await pool.execute("UPDATE ai_models SET order_enabled=0 WHERE model_id=?",[modelId]);
  await assert.rejects(table(question("Model ineligible")),/AI_MODEL_INELIGIBLE/);
  await pool.execute("UPDATE ai_models SET order_enabled=1 WHERE model_id=?",[modelId]);
  await setting("api_openai_v1_meta",{enabled:true,parts:1,keyGeneration:2,revision:1,suffix:fakeKey.slice(-4)});
  await assert.rejects(table(question("Stale model discovery")),/AI_MODEL_INELIGIBLE/);
  await setting("api_openai_v1_meta",{enabled:true,parts:1,keyGeneration:1,revision:0,suffix:fakeKey.slice(-4)});
  // Automated TEST mode cannot enable the paid route. Exercise the shared
  // administrator flow and actual Responses parser through a mocked transport.
  let apiCalls=0;
  globalThis.fetch = async (target,options) => {
    apiCalls++;
    assert.equal(target,"https://api.openai.com/v1/responses");
    assert.equal(options.headers.Authorization,`Bearer ${fakeKey}`);
    assert.equal(JSON.parse(options.body).input,admInput.question);
    assert.equal((await record(admInput)).state,"DISPATCHING");
    return Response.json({id:"resp_synthetic",model:modelId,status:"completed",output:[{type:"message",content:[{type:"output_text",text:"ADM answer"}]}],
      usage:{input_tokens:123,input_tokens_details:{cached_tokens:10},output_tokens:12,output_tokens_details:{reasoning_tokens:4}}});
  };
  const result = await adminMock(admInput,payload=>requestAssistantResponses(fakeKey,payload,1000));
  assert.equal(result.state,"SUCCEEDED"); assert.equal(result.answer,"ADM answer");
  assert.equal(result.modelId,modelId); assert.equal(result.reasoningEffort,"low");
  assert.ok(Number.isInteger(result.response?.durationMs));assert.deepEqual(result.response?.usage,actualUsage);
  assert.equal(apiCalls,1);
  assert.equal((await record(admInput)).access_type,"ADMIN");
  assert.equal((await record(admInput)).provider_kind,"MOCK");
  assert.equal((await direct.execute("SELECT COUNT(*) n FROM ai_access_question_counts WHERE access_type='ADMIN' AND subject_id=?",[staffId]))[0][0].n,0);
  assert.deepEqual(await getAiUsageSummary(summaryAt),usageBefore);
  const stillBlocked = request(staffCookies.ADM,question("Configured but no approval"));
  assert.equal((await withRequest(stillBlocked,()=>route.POST(stillBlocked))).status,400);
  const wrongOrigin = request(staffCookies.ADM,question("wrong origin"),"https://other.example");
  assert.equal((await withRequest(wrongOrigin,()=>route.POST(wrongOrigin))).status,403);
  await direct.execute("UPDATE staff_sessions SET owner_reauthenticated_at=NULL WHERE staff_id=? AND session_type='ADMIN'",[staffId]);
  const stale = request(staffCookies.ADM,question("stale owner"));
  assert.equal((await withRequest(stale,()=>route.POST(stale))).status,428);
  assert.equal(apiCalls,1);
  console.log("PASS real TEST DB auth, committed requests, counters, conversation history, duplicate, unknown/incomplete and storage failure; ADM mock with paid POST blocked, generation and usage exclusion");
} finally {
  globalThis.fetch = originalFetch;
  await pool.end();
  delete globalThis.__tdkonMysqlPool;
  try {
    if (requestIds.size) {
      await direct.query("DELETE FROM ai_conversation_turns WHERE request_id IN (?)",[[...requestIds]]);
      await direct.query("DELETE FROM ai_usage_requests WHERE request_id IN (?)",[[...requestIds]]);
    }
    for (const [sql,args] of cleanup) await direct.execute(sql,args);
    if (before) {
      assert.deepEqual(await snapshot(),before);
      console.log(`PASS committed fixture rows removed; ${protectedTables.length} protected TEST DB table hashes equal`);
    }
  } finally { await direct.end(); }
}
