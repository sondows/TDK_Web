import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({path:".env.local",quiet:true});assert.equal(process.env.DB_NAME,"TDK_POS_TEST");
const conn=await mysql.createConnection({host:process.env.DB_HOST,port:Number(process.env.DB_PORT??3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:"TDK_POS_TEST",dateStrings:true});
try {
  assert.equal((await conn.query("SELECT DATABASE() name"))[0][0].name,"TDK_POS_TEST");
  const tables=["ai_models","ai_model_prices","system_settings","audit_logs","ai_cost_reservations","ai_dispatch_requests","ai_budget_periods"];
  const hashes={};for(const table of tables){const [rows]=await conn.query(`SELECT * FROM \`${table}\``);hashes[table]={count:rows.length,sha256:createHash("sha256").update(JSON.stringify(rows.map(JSON.stringify).sort())).digest("hex")};}
  const [refs]=await conn.execute("SELECT setting_key FROM system_settings WHERE setting_value LIKE ? ORDER BY setting_key",["%gpt-5.6-luna%"]);
  const [reservations]=await conn.execute("SELECT status,transport_state,COUNT(*) n FROM ai_cost_reservations WHERE model_id=? GROUP BY status,transport_state",["gpt-5.6-luna"]);
  const [models]=await conn.query("SELECT model_id,enabled,order_enabled,translation_enabled,current_price_version,revision FROM ai_models ORDER BY model_id");
  const [archiveAudit]=await conn.execute("SELECT action_type,staff_id,created_at FROM audit_logs WHERE entity_type='AI_MODEL' AND action_type='AI_MODEL_ARCHIVE' AND description LIKE ? ORDER BY audit_log_id DESC LIMIT 1",["%gpt-5.6-luna%"]);
  const [owners]=await conn.query("SELECT COUNT(*) n FROM admin_security_owners o JOIN staff s ON s.staff_id=o.staff_id WHERE s.is_active=1 AND s.admin_enabled=1");
  console.log(JSON.stringify({database:"TDK_POS_TEST",hashes,models,referenceKeys:refs.map(r=>r.setting_key),reservations,archiveAudit,activeOwners:owners[0].n},null,2));
} finally {await conn.end();}
