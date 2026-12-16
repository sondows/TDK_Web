import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { register } from "node:module";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path:".env.local", quiet:true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST", "This test is restricted to TDK_POS_TEST");
const direct = await mysql.createConnection({ host:process.env.DB_HOST, port:Number(process.env.DB_PORT ?? 3306), user:process.env.DB_USER,
  password:process.env.DB_PASSWORD, database:"TDK_POS_TEST", dateStrings:true });
const query = async (statement, values=[]) => (await direct.execute(statement, values))[0];
const scaled = value => { const [whole,fraction=""] = value.split("."); return BigInt(whole) * 1_000_000_000n + BigInt(fraction.padEnd(9,"0")); };
const suffix = randomBytes(6).toString("hex"), name = `AI2D cap ${suffix}`, code = `AI2D${suffix}`;
let staffId = null, secondStaffId = null, pool = null;
try {
  assert.equal((await query("SELECT DATABASE() AS name"))[0].name, "TDK_POS_TEST");
  assert.equal((await query("SELECT COUNT(*) AS n FROM ai_model_safety_policy WHERE policy_id=1"))[0].n, 0,
    "Do not alter an existing safety policy");
  assert.equal((await query("SELECT COUNT(*) AS n FROM system_settings WHERE setting_key='ai_model_cached_input_cap_v1'"))[0].n, 0,
    "Do not alter an existing cached-input cap");
  staffId = Number((await query("INSERT INTO staff(staff_code,name,role,is_active,admin_enabled) VALUES (?,?,'MANAGER',1,1)", [code,name])).insertId);
  secondStaffId = Number((await query("INSERT INTO staff(staff_code,name,role,is_active,admin_enabled) VALUES (?,?,'MANAGER',1,1)", [`${code}B`,`${name} B`])).insertId);
  register("./qr-promotion-test-loader.mjs", import.meta.url);
  const [{ saveManagedPriceCaps, getManagedPriceCaps, SafetyPolicyConflict }, connection] = await Promise.all([
    import("../src/lib/ai-model-safety-policy.ts"), import("../src/db/index.ts")
  ]);
  pool = connection.pool;
  await assert.rejects(saveManagedPriceCaps({ revision:0, maxInputUsd:"1e-2", maxCachedInputUsd:"0.02", maxOutputUsd:"0.5" }, staffId));
  await assert.rejects(saveManagedPriceCaps({ revision:0, maxInputUsd:0, maxCachedInputUsd:"0.02", maxOutputUsd:"0.5" }, staffId));
  assert.equal((await query("SELECT COUNT(*) AS n FROM ai_model_safety_policy WHERE policy_id=1"))[0].n, 0,
    "Invalid exact-decimal values must not create safety policy state");
  const initial = await saveManagedPriceCaps({ revision:0, maxInputUsd:"0.2", maxCachedInputUsd:"0.02", maxOutputUsd:"0.5" }, staffId);
  assert.deepEqual([initial.maxInputUsd,initial.maxCachedInputUsd,initial.maxOutputUsd,initial.revision], ["0.200000000","0.02","0.500000000",1]);
  const races = await Promise.allSettled([
    saveManagedPriceCaps({ revision:1, maxInputUsd:"0.3", maxCachedInputUsd:"0.03", maxOutputUsd:"0.6" }, staffId),
    saveManagedPriceCaps({ revision:1, maxInputUsd:"0.4", maxCachedInputUsd:"0.04", maxOutputUsd:"0.7" }, secondStaffId),
  ]);
  assert.equal(races.filter(item => item.status === "fulfilled").length, 1);
  assert.equal(races.filter(item => item.status === "rejected" && item.reason instanceof SafetyPolicyConflict).length, 1);
  const latest = await getManagedPriceCaps();
  assert.equal(latest.revision, 2);
  assert.ok([["0.3","0.03","0.6"],["0.4","0.04","0.7"]].some(values =>
    values.every((value,index) => scaled(value) === scaled([latest.maxInputUsd,latest.maxCachedInputUsd,latest.maxOutputUsd][index]))));
  assert.ok([staffId,secondStaffId].includes(latest.updatedByStaffId));
  const savedRows = await query("SELECT revision,max_input_usd,max_output_usd,updated_by_staff_id FROM ai_model_safety_policy WHERE policy_id=1");
  assert.equal(savedRows[0].revision, 2); assert.ok([staffId,secondStaffId].includes(Number(savedRows[0].updated_by_staff_id)));
  assert.equal((await query("SELECT COUNT(*) AS n FROM audit_logs WHERE staff_id IN (?,?) AND action_type='AI_MODEL_SAFETY_CAP_UPDATE'", [staffId,secondStaffId]))[0].n, 2);
  console.log("PASS TDK_POS_TEST safety cap transaction, exact decimals, manager audit and stale-revision conflict");
} finally {
  if (pool) await pool.end();
  const syntheticIds = [staffId,secondStaffId].filter(value => value !== null);
  if (syntheticIds.length) {
    const placeholders = syntheticIds.map(() => "?").join(",");
    await query(`DELETE FROM audit_logs WHERE staff_id IN (${placeholders}) AND action_type='AI_MODEL_SAFETY_CAP_UPDATE'`, syntheticIds);
    await query(`DELETE FROM system_settings WHERE setting_key='ai_model_cached_input_cap_v1' AND updated_by_staff_id IN (${placeholders})`, syntheticIds);
    await query(`DELETE FROM ai_model_safety_policy WHERE policy_id=1 AND updated_by_staff_id IN (${placeholders})`, syntheticIds);
    await query(`DELETE FROM staff WHERE staff_id IN (${placeholders})`, syntheticIds);
  }
  const remaining = {
    policy:(await query("SELECT COUNT(*) AS n FROM ai_model_safety_policy WHERE policy_id=1"))[0].n,
    cachedCap:(await query("SELECT COUNT(*) AS n FROM system_settings WHERE setting_key='ai_model_cached_input_cap_v1'"))[0].n,
    staff:(await query("SELECT COUNT(*) AS n FROM staff WHERE staff_code IN (?,?)", [code,`${code}B`]))[0].n,
  };
  if (remaining.policy || remaining.cachedCap || remaining.staff) throw new Error(`Synthetic test cleanup incomplete: ${JSON.stringify(remaining)}`);
  console.log("TEST synthetic cap cleanup", remaining);
  await direct.end();
}
