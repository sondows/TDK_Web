import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({path:".env.local",quiet:true});
assert.equal(process.env.DB_NAME,"TDK_POS_TEST");
assert.notEqual(process.env.AI_ASSISTANT_PAID_TEST_ENABLED,"true");
const db=await mysql.createConnection({host:process.env.DB_HOST,port:Number(process.env.DB_PORT||3306),
  user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:"TDK_POS_TEST",connectTimeout:5000});
const required={
  ai_models:["model_id","current_price_version","enabled","order_enabled","translation_enabled","text_verified","revision"],
  ai_model_prices:["model_id","price_version","approval_status","input_usd","cached_input_usd","output_usd","bounded_rates_verified","cache_write_30m_usd"],
  ai_model_price_reviews:["review_id","model_id","status","approved_price_version"],
  ai_model_discovery_snapshots:["key_generation","checked_at","status"],
  ai_model_discoveries:["key_generation","model_id"],
  ai_model_safety_policy:["policy_id","max_input_usd","max_output_usd"],
  ai_knowledge_entries:["entry_id","category","enabled","menu_id","content"],
  ai_knowledge_categories:["category_id","name"],
  ai_knowledge_localization_sources:["entry_id"],ai_knowledge_localization_entries:["entry_id"],
  ai_admin_paid_permissions:["staff_id","enabled"],
  ai_batch_prices:["model_id","price_version"],ai_batch_current_prices:["model_id","price_version"],
  ai_budget_periods:["period_key","area"],ai_cost_reservations:["request_id","model_id","price_version","transport_state","status"],
  ai_dispatch_requests:["request_id","idempotency_hash","state","charges_verified","actual_nano_usd"],
  ai_usage_requests:["request_id","idempotency_hash","subject_hash","fingerprint","model_id","purpose","price_version","state",
    "created_at","completed_at","input_tokens","cached_input_tokens","output_tokens","reasoning_tokens","usage_confirmed","access_type","provider_kind"],
  ai_access_question_counts:["access_type","subject_id","period_key","call_count"],
  ai_question_daily_counts:["seoul_day","call_count"],ai_question_session_counts:["session_id","call_count"],
  ai_assistant_policy:["policy_id","revision","table_limit","table_unlimited","external_limit","external_unlimited","staff_daily_limit",
    "staff_unlimited","customer_role","staff_role","max_question_chars","history_pairs","max_input_bytes","max_output_tokens"],
  ai_conversation_turns:["request_id","conversation_id","owner_type","owner_id","question","answer","created_at"],
};
const tables=Object.keys(required);
async function snapshot(){
  const out={};
  for(const table of [...tables,"system_settings","audit_logs"]){
    const [rows]=await db.query(`SELECT * FROM \`${table}\``);
    out[table]=createHash("sha256").update(JSON.stringify(rows.map(row=>JSON.stringify(row)).sort())).digest("hex");
  }
  return out;
}
try {
  const [[identity]]=await db.query("SELECT DATABASE() name, VERSION() version");
  assert.equal(identity.name,"TDK_POS_TEST");
  const [metadata]=await db.query("SELECT TABLE_NAME,ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN (?)",[tables]);
  const [columns]=await db.query("SELECT TABLE_NAME,COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE,COLUMN_DEFAULT FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN (?)",[tables]);
  for(const [table,names] of Object.entries(required)){
    assert.equal(metadata.find(row=>row.TABLE_NAME===table)?.ENGINE,"InnoDB",table);
    for(const name of names)assert.ok(columns.some(row=>row.TABLE_NAME===table&&row.COLUMN_NAME===name),`${table}.${name}`);
  }
  const column=(table,name)=>columns.find(row=>row.TABLE_NAME===table&&row.COLUMN_NAME===name);
  assert.equal(column("ai_usage_requests","provider_kind").COLUMN_TYPE,"enum('REAL','MOCK')");
  assert.equal(column("ai_usage_requests","provider_kind").IS_NULLABLE,"YES");
  assert.equal(column("ai_usage_requests","access_type").COLUMN_TYPE,"enum('TABLE','EXTERNAL','STAFF','ADMIN')");
  assert.equal(column("ai_access_question_counts","access_type").COLUMN_TYPE,"enum('TABLE','EXTERNAL','STAFF')");
  assert.equal(column("ai_usage_requests","created_at").COLUMN_TYPE,"datetime(6)");
  assert.equal(column("ai_conversation_turns","created_at").COLUMN_TYPE,"datetime(6)");
  for(const field of ["max_question_chars","history_pairs","max_input_bytes","max_output_tokens"]){
    assert.equal(column("ai_assistant_policy",field).IS_NULLABLE,"YES");
  }
  const [indexes]=await db.query("SELECT TABLE_NAME,INDEX_NAME,COLUMN_NAME,SEQ_IN_INDEX,NON_UNIQUE FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN (?)",[tables]);
  const key=(table,name,unique,fields)=>{
    const rows=indexes.filter(row=>row.TABLE_NAME===table&&row.INDEX_NAME===name).sort((a,b)=>a.SEQ_IN_INDEX-b.SEQ_IN_INDEX);
    assert.deepEqual(rows.map(row=>row.COLUMN_NAME),fields);
    if(unique)assert.ok(rows.every(row=>Number(row.NON_UNIQUE)===0));
  };
  key("ai_usage_requests","PRIMARY",true,["request_id"]);
  key("ai_usage_requests","uq_ai_usage_idempotency",true,["idempotency_hash"]);
  key("ai_usage_requests","idx_ai_usage_period_price",false,["created_at","model_id","price_version"]);
  key("ai_access_question_counts","PRIMARY",true,["access_type","subject_id","period_key"]);
  key("ai_conversation_turns","PRIMARY",true,["request_id"]);
  key("ai_conversation_turns","idx_ai_turn_owner_conversation",false,["owner_type","owner_id","conversation_id","created_at","request_id"]);
  const before=await snapshot();
  const [sources]=await db.query("SELECT provider_kind,COUNT(*) AS calls FROM ai_usage_requests GROUP BY provider_kind");
  const [[legacy]]=await db.query("SELECT COUNT(*) AS reservations FROM ai_cost_reservations");
  const [settings]=await db.query("SELECT setting_key,setting_value FROM system_settings WHERE setting_key IN ('api_openai_v1_meta','api_openai_v1_connection','ai_assistant_v1_orderModel','ai_assistant_v1_translationModel','ai_assistant_v1_orderEnabled','ai_assistant_v1_translationEnabled')");
  const values=new Map(settings.map(row=>[row.setting_key,JSON.parse(row.setting_value)]));
  const meta=values.get("api_openai_v1_meta");
  assert.ok(!meta?.enabled&&!meta?.parts);
  assert.ok(!values.get("ai_assistant_v1_orderModel")&&!values.get("ai_assistant_v1_translationModel"));
  const [[knowledge]]=await db.query("SELECT COUNT(*) n FROM ai_knowledge_entries WHERE enabled=1");
  const [[menu]]=await db.query("SELECT COUNT(*) n FROM menus");
  console.log(JSON.stringify({database:identity.name,version:identity.version,verifiedTables:tables.length,usageByOrigin:sources,legacyReservations:legacy.reservations,
    apiKeyConfigured:false,apiKeyEnabled:false,orderModelSelected:false,translationModelSelected:false,
    enabledKnowledgeRows:knowledge.n,menuRows:menu.n}));
  assert.deepEqual(await snapshot(),before);
  console.log(`PASS schema, constraints/index metadata and read-only preservation of ${tables.length+2} table hashes`);
} finally {await db.end();}
