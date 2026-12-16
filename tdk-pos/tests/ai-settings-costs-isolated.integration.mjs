import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
dotenv.config({ path:".env.local", quiet:true });
assert.equal(process.env.DB_NAME,"TDK_POS_TEST"); assert.equal(process.env.NODE_ENV,"test");
const opts={host:process.env.DB_HOST,port:Number(process.env.DB_PORT??3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:"TDK_POS_TEST"};
const direct=await mysql.createConnection(opts), pool=mysql.createPool({...opts,connectionLimit:1});
const tables=["system_settings","audit_logs","ai_budget_periods","ai_models","ai_model_prices"];
async function snapshot(){const out={};for(const table of tables){const [rows]=await direct.query(`SELECT * FROM \`${table}\``);out[table]=createHash("sha256").update(JSON.stringify(rows.map(JSON.stringify).sort())).digest("hex");}return out;}
let baseline;
try {
  const [[db]]=await direct.query("SELECT DATABASE() name");assert.equal(db.name,"TDK_POS_TEST");baseline=await snapshot();
  const connection=await pool.getConnection();
  await connection.query("CREATE TEMPORARY TABLE system_settings(setting_key VARCHAR(100) PRIMARY KEY,setting_value VARCHAR(255) NOT NULL,updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_by_staff_id BIGINT NULL) ENGINE=InnoDB");
  await connection.query("CREATE TEMPORARY TABLE audit_logs(audit_log_id BIGINT PRIMARY KEY AUTO_INCREMENT,staff_id BIGINT NULL,device_id BIGINT NULL,action_type VARCHAR(50) NOT NULL,entity_type VARCHAR(50) NOT NULL,entity_id BIGINT NULL,description VARCHAR(1000) NULL,created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB");
  await connection.query("CREATE TEMPORARY TABLE ai_budget_periods(period_key CHAR(7) NOT NULL,area VARCHAR(8) NOT NULL,budget_nano_usd DECIMAL(30,0) NULL,request_cap_nano_usd DECIMAL(30,0) NULL,spent_nano_usd DECIMAL(30,0) NOT NULL DEFAULT 0,reserved_nano_usd DECIMAL(30,0) NOT NULL DEFAULT 0,revision BIGINT UNSIGNED NOT NULL DEFAULT 0,updated_by_staff_id BIGINT NULL,created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(period_key,area)) ENGINE=InnoDB");
  await connection.query("CREATE TEMPORARY TABLE ai_cost_reservations(request_id VARCHAR(80),period_key CHAR(7),area VARCHAR(8)) ENGINE=InnoDB");
  await connection.query("CREATE TEMPORARY TABLE ai_dispatch_requests(request_id VARCHAR(80),state VARCHAR(32)) ENGINE=InnoDB");
  connection.release();globalThis.__tdkonMysqlPool=pool;process.env.TDK_API_ENCRYPTION_KEY=randomBytes(32).toString("hex");
  const { AI_DEFAULTS }=await import("../src/lib/ai-settings-model.ts"), settings=await import("../src/lib/ai-settings.ts"), admin=await import("../src/lib/admin-ai-boundary.ts"), costs=await import("../src/lib/openai-costs-credentials.ts"), budget=await import("../src/lib/ai-cost-dashboard.ts");
  const values={...AI_DEFAULTS,customerOrderLimit:3,customerTranslationLimit:4,exchangeRateWon:1400};
  await settings.saveAiSettings(values,0,0,{descriptionEnabled:true,translationEnabled:false,descriptionModel:null,translationModel:null});
  assert.equal((await settings.getAiSettings()).settings.customerOrderLimit,3);assert.equal((await settings.getAiSettings()).settings.exchangeRateWon,1400);
  assert.equal((await admin.getAdminAiSettings()).descriptionEnabled,true);assert.equal((await admin.getAdminAiSettings()).translationEnabled,false);
  await assert.rejects(settings.saveAiSettings(values,0,0),/다른 관리자/);
  const testKey=`sk-admin-synthetic-${randomBytes(20).toString("hex")}`;
  await costs.saveCostsCredential({key:testKey,projectId:"proj_synthetic",revision:0,remove:false},0);
  assert.deepEqual(await costs.getCostsCredentialState(),{configured:true,projectId:"proj_synthetic",revision:1});
  assert.equal((await costs.readCostsCredentialForFuture()).key,testKey);
  const refresh=await import("../src/lib/openai-costs-refresh.ts");
  assert.equal((await refresh.getOpenAiCostsResult()).status,"NOT_QUERIED");
  const transport=async path=>{const u=new URL(path,"https://api.openai.com"),start=Number(u.searchParams.get("start_time")),end=Number(u.searchParams.get("end_time"));return Response.json({object:"page",has_more:false,next_page:null,data:[{object:"bucket",start_time:start,end_time:end,results:[{project_id:"proj_synthetic",amount:{value:0.25,currency:"usd"}}]}]});};
  const success=await refresh.refreshOpenAiCostsMock(transport,0);assert.equal(success.status,"SUCCESS");assert.equal(success.amount,"250000000");assert.ok(success.checkedAt);
  const failure=await refresh.refreshOpenAiCostsMock(async()=>new Response("",{status:503}),0);assert.equal(failure.status,"FAILED");assert.equal(failure.amount,success.amount);assert.equal(failure.checkedAt,success.checkedAt);
  const [stored]=await pool.query("SELECT setting_value FROM system_settings WHERE setting_key LIKE 'api_openai_costs_v1_secret_%'");assert.ok(stored.length);assert.ok(stored.every(x=>!x.setting_value.includes(testKey)));
  await assert.rejects(costs.saveCostsCredential({key:testKey,projectId:"proj_synthetic",revision:0,remove:false},0),/CONFIG_CONFLICT/);
  await costs.saveCostsCredential({key:testKey,projectId:"proj_other",revision:1,remove:false},0);assert.equal((await refresh.getOpenAiCostsResult()).status,"NOT_QUERIED");
  await costs.saveCostsCredential({key:"",projectId:"",revision:2,remove:true},0);assert.equal((await costs.getCostsCredentialState()).configured,false);assert.equal((await refresh.getOpenAiCostsResult()).status,"UNCONFIGURED");
  const dashboard=await budget.getAiCostDashboard();const changes=dashboard.areas.map(x=>({area:x.area,budget:"1000",revision:null}));
  await budget.saveAiMonthlyBudgets(dashboard.period,changes,0);const current=await budget.getAiCostDashboard();assert.ok(current.areas.every(x=>x.budget==="1000"));
  await assert.rejects(budget.saveAiMonthlyBudgets(dashboard.period,changes,0),/BUDGET_CONFLICT/);
  const [rows]=await pool.query("SELECT COUNT(*) n FROM system_settings WHERE setting_key LIKE 'api_openai_costs_v1_secret_%'");assert.equal(rows[0].n,0);
  console.log(JSON.stringify({database:"TDK_POS_TEST",storage:"CONNECTION_LOCAL_TEMPORARY_TABLES",settingsSave:"PASS",budgetsSave:"PASS",syntheticKeyEncryption:"PASS",revisionConflict:"PASS",costsSuccessFailureAndScope:"PASS",externalRequests:0}));
} finally {
  await pool.end();delete globalThis.__tdkonMysqlPool;delete process.env.TDK_API_ENCRYPTION_KEY;
  if(baseline){assert.deepEqual(await snapshot(),baseline);console.log(JSON.stringify({protectedHashes:"MATCH",temporaryTables:"REMOVED_ON_DISCONNECT"}));}
  await direct.end();
}
