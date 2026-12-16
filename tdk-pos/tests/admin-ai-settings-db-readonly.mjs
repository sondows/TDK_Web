import assert from "node:assert/strict";
import dotenv from "dotenv";
dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST", "Only TDK_POS_TEST is permitted");
const { pool } = await import("../src/db/index.ts");
try {
  const [[target]] = await pool.query("SELECT DATABASE() AS name, VERSION() AS version");
  assert.equal(target.name, "TDK_POS_TEST");
  const [rows] = await pool.query("SELECT setting_key FROM system_settings WHERE setting_key IN ('ai_admin_v1_enabled','ai_admin_v1_description_model','ai_admin_v1_translation_model')");
  const { getAdminAiSettings } = await import("../src/lib/admin-ai-boundary.ts");
  const settings = await getAdminAiSettings();
  if (!rows.length) assert.deepEqual(settings, { enabled: false, descriptionModel: null, translationModel: null });
  console.log(JSON.stringify({ database: target.name, version: target.version, mode: "READ_ONLY", present: rows.length, defaultOff: !rows.length && !settings.enabled, modelSelectionsPresent: Boolean(settings.descriptionModel || settings.translationModel) }));
} finally { await pool.end(); }
