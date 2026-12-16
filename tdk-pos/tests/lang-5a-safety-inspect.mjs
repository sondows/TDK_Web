import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST", "Only TDK_POS_TEST is permitted");
const db = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER,
  password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", dateStrings: true, connectTimeout: 5000 });
try {
  await db.query("SET TRANSACTION READ ONLY");
  await db.beginTransaction();
  const [[target]] = await db.query("SELECT DATABASE() AS name, VERSION() AS version");
  assert.equal(target.name, "TDK_POS_TEST");
  const names = ["ai_models", "ai_model_prices", "ai_model_safety_policy", "ai_model_discovery_snapshots", "ai_model_discoveries", "system_settings", "staff", "ai_knowledge_entries", "ai_knowledge_localization_sources", "ai_knowledge_localization_entries", "menus", "menu_translations", "menu_localization_sources", "menu_localization_entries", "audit_logs"];
  const snapshot = {};
  for (const name of names) {
    const [rows] = await db.query(`SELECT * FROM \`${name}\``);
    snapshot[name] = { count: rows.length, hash: createHash("sha256").update(JSON.stringify(rows.map(row => JSON.stringify(row)).sort())).digest("hex") };
  }
  const [models] = await db.query("SELECT model_id,current_price_version FROM ai_models ORDER BY model_id");
  const [versions] = await db.query("SELECT price_version FROM ai_model_prices WHERE price_version IN (71,72) ORDER BY price_version");
  const [adminSettings] = await db.query("SELECT setting_key FROM system_settings WHERE setting_key IN ('ai_admin_v1_enabled','ai_admin_v1_description_model','ai_admin_v1_translation_model') ORDER BY setting_key");
  const [flags] = await db.query("SELECT setting_key,setting_value FROM system_settings WHERE setting_key IN ('ai_assistant_v1_orderEnabled','ai_assistant_v1_translationEnabled')");
  const enabledFlags = {};
  for (const name of ["orderEnabled", "translationEnabled"]) {
    const row = flags.find(value => value.setting_key === `ai_assistant_v1_${name}`);
    if (!row) enabledFlags[name] = "DEFAULT_FALSE";
    else { try { const value = JSON.parse(row.setting_value); enabledFlags[name] = typeof value === "boolean" ? value : "INVALID"; } catch { enabledFlags[name] = "INVALID"; } }
  }
  await db.rollback();
  console.log(JSON.stringify({ database: target.name, version: target.version, mode: "READ_ONLY", enabledFlags, adminSettingsPresent: adminSettings.map(row => row.setting_key), models, protectedPriceVersions: versions.map(row => row.price_version), snapshot }));
} finally { await db.end(); }
