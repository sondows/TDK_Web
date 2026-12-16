import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = ts.transpileModule(readFileSync(new URL("../src/lib/ai-cost-reservation-context.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function fixture({ hint = 3, current = 3, enabled = true, policyAllowed = true } = {}) {
  const events = [], keys = {}, prices = {};
  const policy = { allowed: policyAllowed, priceVersion: 71, modelRevision: 1, inputUsd: "1", outputUsd: "2", cachedInputUsd: "0.1", cacheStatus: "PRICED" };
  const tx = { select: () => ({ from: table => ({ where: () => ({
    limit: () => ({ then: resolve => { events.push("key-hint"); return resolve([{ settingValue: JSON.stringify({ keyGeneration: hint }) }]); },
      for: async () => { events.push("key-confirm"); return [{ settingValue: JSON.stringify({ keyGeneration: current, enabled, parts: 1 }) }]; } }),
    for: async () => { assert.equal(table, prices); events.push("price-confirm"); return [{ currency: "USD", unitTokens: 1000000 }]; },
  }) }) }) };
  const mocks = { "server-only": {}, "drizzle-orm": { eq: () => ({}), and: () => ({}) }, "next/headers": {}, "@/db": {},
    "@/db/schema": { systemSettings: keys, aiModelPrices: prices },
    "@/lib/admin-ai-settings-model": {}, "@/lib/admin-auth": {}, "@/lib/auth": {},
    "@/lib/ai-settings": { getAiSettingsForCallInTransaction: async () => { events.push("settings"); return { settings: { orderModel: "synthetic", orderEnabled: true, orderTokens: 50 } }; } },
    "@/lib/ai-model-management": { getManagedCallPolicyInTransaction: async (_tx, input) => { events.push("model-caps-key-locks"); assert.equal(input.keyGeneration, hint); return policy; } } };
  const exports = {}; runInNewContext(source, { exports, require: name => { assert.ok(name in mocks, name); return mocks[name]; }, Error, Number, JSON });
  return { call: () => exports.getCustomerCostContext(tx, "ORDER"), events };
}
test("customer context takes model policy locks before confirming key generation", async () => {
  const f = fixture(); const context = await f.call(); assert.equal(context.keyGeneration, 3);
  assert.deepEqual(f.events, ["settings", "key-hint", "model-caps-key-locks", "key-confirm", "price-confirm"]);
});
test("key generation change, deletion or invalid price approval fails closed", async () => {
  for (const input of [{ current: 4 }, { enabled: false }, { policyAllowed: false }]) await assert.rejects(fixture(input).call());
});
