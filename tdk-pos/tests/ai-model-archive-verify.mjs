import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
dotenv.config({path:".env.local",quiet:true});assert.equal(process.env.DB_NAME,"TDK_POS_TEST");
const {db,pool}=await import("../src/db/index.ts");
const direct=await mysql.createConnection({host:process.env.DB_HOST,port:Number(process.env.DB_PORT??3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:"TDK_POS_TEST",dateStrings:true});
try {
  assert.equal((await pool.query("SELECT DATABASE() name"))[0][0].name,"TDK_POS_TEST");
  const management=await import("../src/lib/ai-model-management.ts");
  const active=(await management.listManagedModels()).models;
  assert.deepEqual(active.map(m=>m.modelId),["gpt-6-luna"]);
  const old=(await management.listManagedModels("gpt-5.6-luna")).models[0];
  assert.equal(old.archived,true);assert.equal(old.enabled,0);assert.equal(old.currentPriceVersion,72);
  assert.equal(old.prices.some(p=>p.priceVersion===72),true);
  const denied=await db.transaction(tx=>management.getManagedCallPolicyInTransaction(tx,{modelId:"gpt-5.6-luna",purpose:"ORDER",keyGeneration:0}));
  assert.equal(denied.allowed,false);assert.ok(denied.reasons.includes("MODEL_NOT_REGISTERED"));
  const [settings]=await direct.query("SELECT * FROM system_settings WHERE setting_key NOT LIKE 'ai_model_archive_v1_%'");
  const [audit]=await direct.query("SELECT * FROM audit_logs ORDER BY audit_log_id LIMIT 684");
  const [recent]=await direct.query("SELECT action_type FROM audit_logs ORDER BY audit_log_id DESC LIMIT 2");
  const digest=rows=>createHash("sha256").update(JSON.stringify(rows.map(JSON.stringify).sort())).digest("hex");
  console.log(JSON.stringify({active:active.map(m=>({id:m.modelId,priceVersion:m.currentPriceVersion,enabled:m.enabled,approval:m.priceApprovalStatus,reasons:m.orderPolicyReasons})),
    archived:{id:old.modelId,priceVersion:old.currentPriceVersion,enabled:old.enabled,policyReasons:denied.reasons},
    previousSettingsHash:digest(settings),previousAuditHash:digest(audit),settingsCount:settings.length,auditCount:audit.length,recentActions:recent.map(r=>r.action_type)},null,2));
} finally {await direct.end();await pool.end();}
