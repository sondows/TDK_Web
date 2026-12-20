import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

const env = dotenv.config({ path: ".env.local", quiet: true }).parsed;
assert.equal(env?.DB_NAME, "TDK_POS_TEST");
const db = await mysql.createConnection({ host: env.DB_HOST, port: Number(env.DB_PORT ?? 3306), user: env.DB_USER, password: env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
const rows = async (sql, params = []) => (await db.execute(sql, params))[0];
const hash = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
async function snapshot() {
  const promotions = await rows("SELECT promotion_id,name,menu_id,kind,revision,enabled,starts_at,ends_at,buy_quantity,reward_quantity,value,created_at,updated_at FROM promotions ORDER BY promotion_id");
  const versions = await rows("SELECT * FROM promotion_versions ORDER BY promotion_id,revision");
  const events = await rows("SELECT * FROM promotion_events ORDER BY event_id");
  return { counts: [promotions.length, versions.length, events.length], hashes: [hash(promotions), hash(versions), hash(events)] };
}
async function schema() {
  return rows("SELECT column_name,column_type,is_nullable,column_default FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='promotions' AND column_name IN ('name','revision','name_translations_json','name_translations_revision') ORDER BY ordinal_position");
}
try {
  assert.equal((await rows("SELECT DATABASE() AS db"))[0].db, "TDK_POS_TEST");
  const before = await snapshot();
  console.log(JSON.stringify({ database: "TDK_POS_TEST", version: (await rows("SELECT VERSION() AS version"))[0].version, schema: await schema(), before }));
  if (process.argv.includes("--apply")) {
    const sql = readFileSync(new URL("../db-migrations/20261219_promotion_name_localization_TEST.sql", import.meta.url), "utf8");
    await db.query("SET SESSION lock_wait_timeout=5");
    await db.query(sql);
    const after = await schema();
    assert.ok(after.some(row => row.column_name === "name_translations_json" && row.column_type === "longtext" && row.is_nullable === "YES"));
    assert.ok(after.some(row => row.column_name === "name_translations_revision" && row.column_type.includes("unsigned") && row.column_default === "0"));
    const checks = await rows("SELECT constraint_name,check_clause FROM information_schema.check_constraints WHERE constraint_schema=DATABASE() AND table_name='promotions' AND check_clause LIKE '%name_translations_json%'");
    assert.ok(checks.some(row => /json_valid/i.test(row.check_clause)));
    assert.deepEqual(await snapshot(), before, "Existing rule, version and event rows must remain identical");
    console.log(JSON.stringify({ after, checks, preserved: true }));
  }
} finally { await db.end(); }
