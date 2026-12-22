import assert from "node:assert/strict";
import {randomBytes,createHash} from "node:crypto";
import mysql from "mysql2/promise";
import dotenv from "dotenv";
dotenv.config({path:".env.local",quiet:true});
assert.equal(process.env.DB_NAME,"TDK_POS_TEST");
const options={host:process.env.DB_HOST,port:Number(process.env.DB_PORT??3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:"TDK_POS_TEST"};
const direct=await mysql.createConnection(options), rawPool=mysql.createPool({...options,connectionLimit:3});
const sources=["system_settings","audit_logs","ai_cost_reservations","ai_dispatch_requests","ai_budget_periods","ai_models","ai_model_prices"];
const suffix=randomBytes(8).toString("hex"), copies=Object.fromEntries(sources.map((name,i)=>[name,`test_daily_${suffix}_${i}`]));
const created=[];
const rewrite=sql=>Object.entries(copies).reduce((s,[oldName,newName])=>s.replaceAll(`\`${oldName}\``,`\`${newName}\``),sql);
function wrap(obj){return new Proxy(obj,{get(target,prop){
  if(prop==="getConnection") return async()=>wrap(await target.getConnection());
  if(prop==="query" || prop==="execute") return (arg,...rest)=>target[prop](typeof arg==="string"?rewrite(arg):{...arg,sql:rewrite(arg.sql)},...rest);
  const v=Reflect.get(target,prop,target);return typeof v==="function"?v.bind(target):v;
}});}
async function hashes(){const out={};for(const table of sources){const [rows]=await direct.query(`SELECT * FROM \`${table}\``);out[table]=createHash("sha256").update(JSON.stringify(rows.map(JSON.stringify).sort())).digest("hex");}return out;}
let before;
try {
  assert.equal((await direct.query("SELECT DATABASE() AS name"))[0][0].name,"TDK_POS_TEST");
  const [grants]=await direct.query("SHOW GRANTS FOR CURRENT_USER");
  const allowed=grants.map(row=>String(Object.values(row)[0])).some(grant=>
    /(?:ALL PRIVILEGES|\bDROP\b)/i.test(grant) && (grant.replaceAll("\\","").includes("`TDK_POS_TEST`.*") || grant.includes("*.*")));
  assert.ok(allowed, "Isolated table tests require a TEST account with DROP privilege for cleanup");
  before=await hashes();
  for(const name of sources){const target=copies[name];assert.match(target,/^test_daily_[0-9a-f]{16}_[0-6]$/);await direct.query(`CREATE TABLE \`${target}\` LIKE \`${name}\``);created.push(target);}
  globalThis.__tdkonMysqlPool=wrap(rawPool);
  const {db}=await import("../src/db/index.ts"), daily=await import("../src/lib/ai-daily-cost.ts");
  const get=()=>db.transaction(tx=>daily.getAiDailyCostInTransaction(tx,new Date("2026-12-21T03:00:00Z")));
  const empty=await get();assert.deepEqual([empty.budget,empty.revision,empty.spent,empty.reserved,empty.enforcement],[null,0,"0","0","NOT_CONFIGURED"]);
  await daily.saveAiDailyBudget({budget:"1000000000",revision:0},1);
  const independent=await mysql.createConnection(options);
  try {const [[row]]=await independent.query(`SELECT setting_value FROM \`${copies.system_settings}\` WHERE setting_key='ai_daily_budget_v1'`);assert.deepEqual(JSON.parse(row.setting_value),{budget:"1000000000",revision:1});} finally {await independent.end();}
  await daily.saveAiDailyBudget({budget:"2000000000",revision:1},1);
  await direct.execute(`INSERT INTO \`${copies.system_settings}\` (setting_key,setting_value) VALUES (?,?)`,["ai_daily_budget_verified_origin_v1",JSON.stringify({version:1,period:"2026-12",offset:540})]);
  await assert.rejects(daily.saveAiDailyBudget({budget:"1",revision:1},1),/BUDGET_CONFLICT/);
  for(const bad of ["-1","1.0","9".repeat(31)]) await assert.rejects(daily.saveAiDailyBudget({budget:bad,revision:2},1),/INVALID_BUDGET/);
  const [audit]=await direct.query(`SELECT description FROM \`${copies.audit_logs}\` ORDER BY audit_log_id`);
  assert.equal(audit.length,2);assert.deepEqual(audit.map(r=>{const d=JSON.parse(r.description);return [d.before,d.after]}),[[null,"1000000000"],["1000000000","2000000000"]]);
  const reservation=(id,status,transport,max,created)=>[id,"ORDER","CUSTOMER","2026-12","GLOBAL","synthetic",1,1,1,"1","1",100,100,max,status,transport,created,created];
  const q=`INSERT INTO \`${copies.ai_cost_reservations}\` (request_id,purpose,area,period_key,global_area,model_id,price_version,model_revision,key_generation,input_usd,output_usd,input_token_bound,output_token_bound,max_nano_usd,status,transport_state,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;
  const list=[reservation("11111111-1111-4111-8111-111111111111","SETTLED","SENT","500000000","2026-12-21 00:00:00"),reservation("22222222-2222-4222-8222-222222222222","RESERVED","NOT_SENT","50000000","2026-12-21 12:00:00"),reservation("33333333-3333-4333-8333-333333333333","RESERVED","UNKNOWN","20000000","2026-12-21 13:00:00"),reservation("44444444-4444-4444-8444-444444444444","RELEASED","NOT_SENT","100000000","2026-12-21 14:00:00"),reservation("55555555-5555-4555-8555-555555555555","RESERVED","NOT_SENT","900000000","2026-12-20 23:59:59"),reservation("66666666-6666-4666-8666-666666666666","RESERVED","NOT_SENT","900000000","2026-12-22 00:00:00")];
  for(const row of list) await direct.execute(q,row);
  await direct.execute(`INSERT INTO \`${copies.ai_dispatch_requests}\` (request_id,idempotency_hash,fingerprint,subject_hash,state,actual_nano_usd) VALUES (?,?,?,?,?,?)`,[list[0][0],"a".repeat(64),"b".repeat(64),"c".repeat(64),"SETTLED","350000000"]);
  const result=await get();assert.deepEqual([result.spent,result.reserved,result.uncertain,result.used,result.remaining],["350000000","70000000","20000000","420000000","1580000000"]);
  await direct.execute(`UPDATE \`${copies.ai_cost_reservations}\` SET status='SETTLED' WHERE request_id=?`,[list[1][0]]);
  await assert.rejects(get(),/DAILY_COST_UNCONFIRMED/);
  await direct.execute(`UPDATE \`${copies.ai_cost_reservations}\` SET status='RESERVED' WHERE request_id=?`,[list[1][0]]);
  await direct.query(`DELETE FROM \`${copies.audit_logs}\``);
  await direct.query(`ALTER TABLE \`${copies.audit_logs}\` CHANGE action_type broken_action_type VARCHAR(50) NOT NULL`);
  try { await assert.rejects(daily.saveAiDailyBudget({budget:"1",revision:2},1)); }
  finally { await direct.query(`ALTER TABLE \`${copies.audit_logs}\` CHANGE broken_action_type action_type VARCHAR(50) NOT NULL`); }
  assert.equal((await get()).budget,"2000000000");
  const outcomes=await Promise.allSettled([daily.saveAiDailyBudget({budget:"3000000000",revision:2},1),daily.saveAiDailyBudget({budget:"4000000000",revision:2},1)]);
  assert.equal(outcomes.filter(item=>item.status==="fulfilled").length,1);
  assert.equal(outcomes.filter(item=>item.status==="rejected" && /BUDGET_CONFLICT/.test(String(item.reason))).length,1);
  await daily.saveAiDailyBudget({budget:"0",revision:3},1);
  const zero=await get();assert.equal(zero.budget,"0");assert.equal(zero.enforcement,"RESERVATION_ENFORCED");assert.equal(zero.remaining,"0");
  console.log("PASS daily DB save, independent read, conflict, audit rollback, Seoul day aggregation and status separation");
} finally {
  await rawPool.end();delete globalThis.__tdkonMysqlPool;
  for(const target of created.reverse()){assert.match(target,/^test_daily_[0-9a-f]{16}_[0-6]$/);await direct.query(`DROP TABLE IF EXISTS \`${target}\``);}
  if(before){assert.deepEqual(await hashes(),before);console.log("PASS existing TEST DB table hashes unchanged");}
  await direct.end();
}
