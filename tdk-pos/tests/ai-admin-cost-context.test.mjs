import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = ts.transpileModule(readFileSync(new URL("../src/lib/ai-cost-reservation-context.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function fixture() {
  const state = { actor: 7, owner: true, active: true, enabled: true, model: "synthetic", keyGeneration: 2, keyEnabled: true, policyAllowed: true };
  const names = ["adminSecurityOwners", "aiModelPrices", "programTrustTokens", "staff", "staffSessions", "systemSettings"];
  const schema = Object.fromEntries(names.map(name => [name, { name }]));
  let staffRead = 0;
  const tx = { select: () => ({ from: table => ({ where: () => ({
    limit: () => ({ then: resolve => resolve([{ settingValue: JSON.stringify({ keyGeneration: state.keyGeneration }) }]),
      for: async () => {
        if (table === schema.staffSessions) return [{ staffId: 7, trustTokenId: 9 }];
        if (table === schema.staff) { staffRead++; return [{ isActive: state.active ? 1 : 0, adminEnabled: 1, terminatedAt: null, staffCode: "x" }]; }
        if (table === schema.adminSecurityOwners) return state.owner ? [{}] : [];
        if (table === schema.programTrustTokens) return [{ enrolledByStaffId: 7, revokedAt: null }];
        if (table === schema.systemSettings) return [{ settingKey: "synthetic", settingValue: JSON.stringify({ keyGeneration: state.keyGeneration, enabled: state.keyEnabled, parts: 1 }) }];
        throw Error("UNEXPECTED_TABLE");
      } }),
    for: async () => [{ currency: "USD", unitTokens: 1000000 }],
  }) }) }) };
  const sql = () => ({}); sql.raw = x => x;
  const mocks = { "server-only": {}, "drizzle-orm": { eq: () => ({}), and: () => ({}), gt: () => ({}), lte: () => ({}), sql }, "next/headers": { cookies: async () => ({ get: () => ({ value: "synthetic-session" }) }) }, "@/db": {}, "@/db/schema": schema,
    "@/lib/ai-settings": {}, "@/lib/auth": { hashSessionToken: () => "synthetic-hash" },
    "@/lib/admin-auth": { ADMIN_SESSION_COOKIE_NAME: "session", ADMIN_SESSION_MAX_AGE_SECONDS: 28800, getCurrentAdminStaff: async () => ({ staffId: state.actor, trustTokenId: 9 }) },
    "@/lib/admin-ai-settings-model": { ADMIN_AI_OUTPUT_TOKEN_LIMIT: 2048, ADMIN_AI_SETTING_KEYS: ["one", "two", "three"], decodeAdminAiSettings: () => ({ enabled: state.enabled, translationEnabled: state.enabled, descriptionEnabled: state.enabled, translationModel: state.model, descriptionModel: state.model }) },
    "@/lib/ai-model-management": { getManagedCallPolicyInTransaction: async () => ({ allowed: state.policyAllowed, priceVersion: 42, modelRevision: 1, inputUsd: "1", outputUsd: "2", cachedInputUsd: "0.1", cacheStatus: "PRICED" }) } };
  const exports = {}; runInNewContext(source, { exports, require: name => { assert.ok(name in mocks, name); return mocks[name]; }, Error, Number, JSON });
  return { state, call: (id = 7) => exports.getAdminCostContext(tx, "ADMIN_TRANSLATION", id), reads: () => staffRead };
}
test("administrator context uses authenticated owner and the shared price policy", async () => {
  const f = fixture(), context = await f.call();
  assert.equal(context.modelId, "synthetic"); assert.equal(context.priceVersion, 42); assert.equal(context.outputTokenBound, 2048); assert.equal(f.reads(), 2);
});
test("administrator context denies identity, owner, employee, settings, key and price failures", async () => {
  for (const change of [{ actor: 8 }, { owner: false }, { active: false }, { enabled: false }, { model: null }, { keyEnabled: false }, { policyAllowed: false }]) {
    const f = fixture(); Object.assign(f.state, change); await assert.rejects(f.call());
  }
});
