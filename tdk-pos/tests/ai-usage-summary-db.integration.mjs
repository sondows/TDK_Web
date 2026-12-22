import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
process.env.NODE_ENV = "test";
assert.notEqual(process.env.AI_ASSISTANT_PAID_TEST_ENABLED, "true");
const direct = await mysql.createConnection({
  host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER,
  password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000,
});
const tables = ["ai_usage_requests","ai_model_prices","ai_models","ai_assistant_policy","ai_access_question_counts",
  "ai_conversation_turns","ai_budget_periods","ai_cost_reservations","ai_dispatch_requests","system_settings","audit_logs"];
const hash = value => createHash("sha256").update(value).digest("hex");
async function snapshot(withoutProvider = false) {
  const result = {};
  for (const table of tables) {
    const [rows] = await direct.query(`SELECT * FROM \`${table}\``);
    result[table] = hash(JSON.stringify(rows.map(row => {
      if (withoutProvider && table === "ai_usage_requests") delete row.provider_kind;
      return JSON.stringify(row);
    }).sort()));
  }
  return result;
}
const write = (sql,args) => direct.execute(sql,args);
const connection = {
  query: direct.query.bind(direct), execute: direct.execute.bind(direct),
  beginTransaction: () => direct.query("SAVEPOINT assistant_policy_test"),
  commit: () => direct.query("RELEASE SAVEPOINT assistant_policy_test"),
  rollback: async () => { await direct.query("ROLLBACK TO SAVEPOINT assistant_policy_test"); await direct.query("RELEASE SAVEPOINT assistant_policy_test"); },
  release() {},
};
globalThis.__tdkonMysqlPool = { query: connection.query, execute: connection.execute, getConnection: async () => connection };
let before;
try {
  assert.equal((await direct.query("SELECT DATABASE() name"))[0][0].name,"TDK_POS_TEST");
  const prior = await snapshot(true);
  const migration = await readFile(new URL("../db-migrations/20261222_ai_usage_provider_kind.sql",import.meta.url),"utf8");
  await direct.query(migration);
  await direct.query(migration);
  assert.deepEqual(await snapshot(true),prior);
  const [columns] = await direct.query("SHOW COLUMNS FROM ai_usage_requests LIKE 'provider_kind'");
  assert.equal(columns[0].Type,"enum('REAL','MOCK')");
  assert.equal(columns[0].Null,"YES");
  before = await snapshot();
  const [indexes] = await direct.query("SHOW INDEX FROM ai_usage_requests");
  assert.ok(indexes.some(row => row.Key_name === "idx_ai_usage_period_price" && row.Column_name === "created_at" && row.Seq_in_index === 1));
  await direct.beginTransaction();
  const { getAiUsageSummary } = await import("../src/lib/ai-usage-summary.ts");
  const { formatUsageUsd, formatUsageWon } = await import("../src/lib/ai-usage-summary-model.ts");
  const { getAssistantPolicyForSettings, saveAssistantPolicy } = await import("../src/lib/ai-assistant-policy.ts");
  const { DEFAULT_ASSISTANT_POLICY, assistantRoleInstructions } = await import("../src/lib/ai-assistant-policy-model.ts");
  const { buildAssistantResponsesRequest } = await import("../src/lib/ai-public-request-model.ts");
  const [[staff]] = await direct.query("SELECT staff_id FROM staff ORDER BY staff_id LIMIT 1");
  assert.ok(staff.staff_id);
  const actor = Number(staff.staff_id);
  const now = new Date("2098-07-02T03:00:00.000Z");
  const empty = await getAiUsageSummary(now);
  assert.equal(empty.today.calls,"0"); assert.equal(empty.month.costNumerator,"0");
  assert.equal(formatUsageUsd("0"),"$0"); assert.equal(formatUsageWon("0",1450),"0원");
  const model = `s4-${randomUUID()}`, another = `s4-${randomUUID()}`;
  for (const id of [model,another]) await write("INSERT INTO ai_models(model_id,display_name,created_by_staff_id,updated_by_staff_id) VALUES (?,?,?,?)",[id,id,actor,actor]);
  async function price(id,input,cache,output,status) {
    const [{insertId}] = await write(`INSERT INTO ai_model_prices(model_id,input_usd,cached_input_usd,output_usd,cache_status,
      service_tier,conditions_text,bounded_rates_verified,source_url,verified_at,effective_from,effective_until,approval_status,approved_by_staff_id,approved_at)
      VALUES (?,?,?,?,?,'default','synthetic',1,'https://developers.openai.com/api/docs/pricing','2098-06-01','2098-06-01',?,?,?,'2098-06-01')`,
      [id,input,cache,output,cache===null?"UNSUPPORTED":"PRICED",status==="RETIRED"?"2098-07-01 15:30:00":null,status,actor]);
    return insertId;
  }
  const old = await price(model,"2","0.5","4","RETIRED");
  const current = await price(model,"3","1","5","APPROVED");
  const other = await price(another,"1",null,"2","APPROVED");
  await write("UPDATE ai_models SET current_price_version=? WHERE model_id=?",[current,model]);
  const row = async ({ id=model, version=old, at="2098-07-01 15:00:00", access="TABLE", kind="REAL", usage=[1000000,250000,500000,120000] }={}) => {
    const requestId=`s4_${randomUUID()}`, idem=hash(requestId);
    await write(`INSERT INTO ai_usage_requests(request_id,idempotency_hash,subject_hash,fingerprint,model_id,purpose,price_version,state,
      input_tokens,cached_input_tokens,output_tokens,reasoning_tokens,usage_confirmed,created_at,access_type,provider_kind)
      VALUES (?,?,?,?,?,'ORDER',?,'SUCCEEDED',?,?,?,?,?,?,?,?)`,
      [requestId,idem,hash(`subject:${requestId}`),hash(`fingerprint:${requestId}`),id,version,...(usage??[null,null,null,null]),usage?1:0,at,access,kind]);
    return {requestId,idem};
  };
  const todayOld = await row(); // $3.625, exactly Seoul midnight
  await row({version:current,at:"2098-07-01 16:00:00",access:"ADMIN",usage:[1000000,250000,500000,100000]}); // $5
  await row({id:another,version:other,access:"STAFF",usage:[1000000,0,1000000,null]}); // $3
  await row({id:another,version:other,at:"2098-07-01 14:59:59.999999",access:"EXTERNAL",usage:[1000000,0,1000000,null]}); // $3, month only
  await row({at:"2098-06-30 15:00:00",access:"EXTERNAL",usage:[0,0,0,null]}); // exact Seoul month boundary
  await row({at:"2098-06-30 14:59:59.999999"}); // before month
  await row({at:"2098-07-02 03:00:00.001"}); // future
  await row({kind:"MOCK"}); await row({kind:null}); await row({usage:null});
  await row({version:other,id:model,access:"STAFF"}); // price belongs to different model
  await row({version:other,id:another,usage:[100,10,10,2]}); // unsupported cache
  await row({version:other,id:another,usage:[1,0,0,null]}); // $0.000001, retain exact precision
  // Existing reservation path is unverified. An overlapping ID must not inflate
  // even the excluded legacy count.
  await write("INSERT INTO ai_budget_periods(period_key,area) VALUES ('2098-07','GLOBAL'),('2098-07','CUSTOMER')");
  const legacySameIdem=`s4-legacy-${randomUUID()}`;
  for (const requestId of [todayOld.requestId,`s4-legacy-${randomUUID()}`,legacySameIdem]) {
    await write(`INSERT INTO ai_cost_reservations(request_id,purpose,area,period_key,model_id,price_version,model_revision,key_generation,input_usd,output_usd,input_token_bound,output_token_bound,max_nano_usd,status,transport_state)
      VALUES (?,'ORDER','CUSTOMER','2098-07',?,?,0,0,2,4,100,100,100,'SETTLED','SENT')`,[requestId,model,old]);
  }
  await write("INSERT INTO ai_dispatch_requests(request_id,idempotency_hash,fingerprint,subject_hash,state) VALUES (?,?,?,?,'SETTLED')",
    [legacySameIdem,todayOld.idem,hash(legacySameIdem),hash(`subject:${legacySameIdem}`)]);
  const summary = await getAiUsageSummary(now);
  assert.equal(summary.today.period,"2098-07-02"); assert.equal(summary.month.period,"2098-07");
  assert.equal(summary.today.calls,"7"); assert.equal(summary.month.calls,"9");
  assert.deepEqual(summary.today.access,{TABLE:"4",EXTERNAL:"0",STAFF:"2",ADMIN:"1",UNKNOWN:"0"});
  assert.equal(summary.month.access.EXTERNAL,"2");
  assert.equal(summary.today.unknownOrigin,"1"); assert.equal(summary.today.unknownUsage,"1"); assert.equal(summary.today.unknownPrice,"2");
  assert.equal(summary.today.costNumerator,"11625001000000000");
  assert.equal(summary.month.costNumerator,"14625001000000000");
  assert.equal(formatUsageUsd(summary.today.costNumerator),"$11.625001");
  assert.equal(formatUsageWon(summary.today.costNumerator,1450),"16,856원");
  assert.equal(summary.today.reasoningTokens,"340002"); // cached and reasoning aren't separately billed
  assert.equal(BigInt(summary.legacyUnverified)-BigInt(empty.legacyUnverified),BigInt(1));
  const [[plan]] = await direct.query("EXPLAIN SELECT model_id,price_version,SUM(input_tokens) FROM ai_usage_requests WHERE created_at>=? AND created_at<=? GROUP BY model_id,price_version",["2098-06-30 15:00:00","2098-07-02 03:00:00"]);
  console.log("PASS usage summary, price versions, period boundaries, exclusions and exact USD/KRW; existing range index available:",plan.possible_keys);

  // The real policy and audit tables are exercised within this outer rollback.
  // No existing shared settings are committed or overwritten by the test.
  const existing = await getAssistantPolicyForSettings();
  await saveAssistantPolicy({ ...existing.policy, tableLimit:0, tableUnlimited:false, externalLimit:17, externalUnlimited:true,
    staffDailyLimit:51, staffUnlimited:true },actor,true);
  let saved = await getAssistantPolicyForSettings();
  assert.deepEqual([saved.policy.tableLimit,saved.policy.tableUnlimited,saved.policy.externalLimit,saved.policy.externalUnlimited,saved.policy.staffDailyLimit],[0,false,17,true,51]);
  assert.equal(saved.policy.maxOutputTokens,existing.policy.maxOutputTokens);
  assert.equal(saved.sharedOutput,existing.sharedOutput);
  await saveAssistantPolicy({...saved.policy,externalUnlimited:false,staffUnlimited:false,maxOutputTokens:678,maxQuestionChars:499,historyPairs:4,maxInputBytes:190000},actor);
  saved = await getAssistantPolicyForSettings();
  assert.deepEqual([saved.policy.externalLimit,saved.policy.externalUnlimited,saved.policy.staffDailyLimit,saved.policy.staffUnlimited],[17,false,51,false]);
  assert.deepEqual([saved.policy.maxQuestionChars,saved.policy.historyPairs,saved.policy.maxInputBytes,saved.policy.maxOutputTokens],[499,4,190000,678]);
  assert.equal(saved.translationMaxOutputTokens,678);
  const customer = "Synthetic customer role", staffRole = "Synthetic staff role";
  await saveAssistantPolicy({...saved.policy,customerRole:customer,staffRole},actor,true);
  saved = await getAssistantPolicyForSettings();
  assert.ok(assistantRoleInstructions(saved.policy,"CUSTOMER","ko").includes(customer));
  assert.ok(!assistantRoleInstructions(saved.policy,"CUSTOMER","ko").includes(staffRole));
  assert.ok(assistantRoleInstructions(saved.policy,"STAFF","ko").includes(staffRole));
  const requestData={policy:saved.policy,language:"ko",question:"synthetic",menus:[],knowledge:[]};
  const customerPayload=buildAssistantResponsesRequest(requestData,"CUSTOMER","gpt-6-luna","low");
  const staffPayload=buildAssistantResponsesRequest(requestData,"STAFF","gpt-6-luna");
  assert.ok(customerPayload.instructions.includes(customer) && !customerPayload.instructions.includes(staffRole));
  assert.ok(staffPayload.instructions.includes(staffRole) && !staffPayload.instructions.includes(customer));
  assert.equal(customerPayload.max_output_tokens,678);
  await saveAssistantPolicy({...saved.policy,customerRole:DEFAULT_ASSISTANT_POLICY.customerRole},actor,true);
  const restored = await getAssistantPolicyForSettings();
  assert.equal(restored.policy.customerRole,DEFAULT_ASSISTANT_POLICY.customerRole);
  assert.equal(restored.policy.staffRole,staffRole);
  assert.equal(restored.policy.maxOutputTokens,678);
  await assert.rejects(saveAssistantPolicy(saved.policy,actor,true),/AI_POLICY_CONFLICT/);
  await assert.rejects(saveAssistantPolicy({...restored.policy,maxQuestionChars:0},actor),/INVALID_AI_POLICY/);
  assert.ok((await direct.query("SELECT COUNT(*) n FROM audit_logs WHERE staff_id=? AND action_type='AI_ASSISTANT_POLICY_UPDATE'",[actor]))[0][0].n >= 4);
  console.log("PASS real policy tables, save/reload, unlimited/zero, role restore, output fallback, audit and conflict");
} finally {
  await direct.rollback();
  delete globalThis.__tdkonMysqlPool;
  try {
    if (before) { assert.deepEqual(await snapshot(),before); console.log("PASS 11 protected table hashes equal after rollback; additive migration verified"); }
  } finally { await direct.end(); }
}
