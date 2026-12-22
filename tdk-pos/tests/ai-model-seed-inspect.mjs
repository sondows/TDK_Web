import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { register } from "node:module";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const connection = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", dateStrings: true });
try {
  const query = async (sql, values = []) => (await connection.execute(sql, values))[0];
  assert.equal((await query("SELECT DATABASE() AS name"))[0].name, "TDK_POS_TEST");
  const ids = ["gpt-6-luna", "gpt-5.6-luna"];
  const models = await query("SELECT * FROM ai_models WHERE model_id IN (?,?) ORDER BY model_id", ids);
  const prices = await query("SELECT * FROM ai_model_prices WHERE model_id IN (?,?) ORDER BY model_id,price_version", ids);
  const settings = await query("SELECT * FROM system_settings ORDER BY setting_key");
  const policy = await query("SELECT * FROM ai_model_safety_policy WHERE policy_id=1");
  const owners = await query("SELECT COUNT(*) AS n FROM admin_security_owners o JOIN staff s ON s.staff_id=o.staff_id WHERE s.is_active=1 AND s.admin_enabled=1");
  const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
  const safeModels = models.map(({ model_id, display_name, text_verified, text_source, text_verified_at, enabled,
    order_enabled, translation_enabled, revision, current_price_version, price_review_required }) =>
    ({ model_id, display_name, text_verified, text_source, text_verified_at, enabled, order_enabled, translation_enabled,
      revision, current_price_version, price_review_required }));
  const safePrices = prices.map(({ model_id, price_version, input_usd, cached_input_usd, output_usd, cache_status,
    service_tier, conditions_text, source_url, verified_at, effective_from, effective_until, approval_status, bounded_rates_verified }) =>
    ({ model_id, price_version, input_usd, cached_input_usd, output_usd, cache_status, service_tier, conditions_text,
      source_url, verified_at, effective_from, effective_until, approval_status, bounded_rates_verified }));
  console.log(JSON.stringify({ database: "TDK_POS_TEST", modelCount: models.length, priceCount: prices.length,
    models: safeModels, prices: safePrices, settingsCount: settings.length, settingsHash: digest(settings), modelsHash: digest(models), pricesHash: digest(prices),
    safetyPolicy: policy.map(p => ({ maxInputUsd: p.max_input_usd, maxOutputUsd: p.max_output_usd })), activeOwners: owners[0].n }, null, 2));
  if (process.argv.includes("--policy")) {
    register("./qr-promotion-test-loader.mjs", import.meta.url);
    const { pool } = await import("../src/db/index.ts");
    try {
      const [rows] = await pool.query("SELECT DATABASE() AS name");
      assert.equal(rows[0].name, "TDK_POS_TEST");
      const { listManagedModels } = await import("../src/lib/ai-model-management.ts");
      const result = await listManagedModels();
      const managed = result.models.filter(model => ids.includes(model.modelId)).map(model => ({
        modelId: model.modelId, accessStatus: model.accessStatus, orderPolicyEligible: model.orderPolicyEligible,
        translationPolicyEligible: model.translationPolicyEligible, callable: model.callable, priceApprovalStatus:model.priceApprovalStatus, orderPolicyReasons:model.orderPolicyReasons,
      }));
      assert.equal(managed.length, 2);
      assert.ok(managed.every(model => !model.orderPolicyEligible && !model.translationPolicyEligible && !model.callable));
      assert.ok(managed.every(model => !model.orderPolicyReasons.includes("SAFETY_CAPS_UNSET") && !model.orderPolicyReasons.includes("PRICE_CAP_EXCEEDED")));
      assert.ok(managed.every(model => model.priceApprovalStatus === "REAPPROVAL_REQUIRED"));
      console.log(JSON.stringify({ managed }, null, 2));
    } finally {
      await pool.end();
    }
  }
} finally {
  await connection.end();
}
