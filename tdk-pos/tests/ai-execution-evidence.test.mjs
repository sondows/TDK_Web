import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { actualCostNanoUsd } from "../src/lib/ai-cost-settlement-model.ts";
import { dispatchBinding } from "../src/lib/ai-dispatch-fingerprint.ts";
import { actualApprovedCacheCost } from "../src/lib/ai-admin-cache-cost.ts";

const code = ts.transpileModule(readFileSync(new URL("../src/lib/ai-execution-evidence.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const identity = { requestId: "11111111-1111-4111-8111-111111111111", purpose: "ORDER", actorStaffId: null, inputTokenBound: 100, subjectHash: "a".repeat(64), idempotencyHash: "b".repeat(64), requestDigest: "c".repeat(64) };
const evidence = { responseId: "res_synthetic", responseModel: "synthetic", usage: { inputTokens: 100, cachedInputTokens: 40, outputTokens: 50, reasoningTokens: 10, totalTokens: 150 } };
function fixture() {
  const reservationTable = { requestId: "requestId" }, dispatchTable = { requestId: "requestId" };
  const reservation = { requestId: identity.requestId, actorStaffId: null, purpose: "ORDER", inputTokenBound: 100, outputTokenBound: 100, modelId: "synthetic", priceVersion: 1, inputUsd: "1", outputUsd: "1", status: "RESERVED", transportState: "UNKNOWN" };
  const binding = dispatchBinding({ ...identity, modelId: reservation.modelId, priceVersion: 1, outputTokenBound: 100 });
  let dispatch = { ...binding, state: "DISPATCHING", chargesVerified: 1, cacheStatus: "PRICED", cachedInputUsd: "0.1" };
  const db = { transaction: async fn => { const copy = structuredClone(dispatch); const tx = { select: () => ({ from: table => ({ where: () => ({ for: async () => [table === reservationTable ? reservation : copy] }) }) }), update: () => ({ set: value => ({ where: async () => Object.assign(copy, value) }) }) }; const result = await fn(tx); dispatch = copy; return result; } };
  const mocks = { "server-only": {}, "node:crypto": { createHash }, "drizzle-orm": { eq: (...v) => v }, "@/db": { db }, "@/db/schema": { aiCostReservations: reservationTable, aiDispatchRequests: dispatchTable }, "@/lib/ai-admin-cache-cost": { actualApprovedCacheCost }, "@/lib/ai-dispatch-fingerprint": { dispatchBinding }, "@/lib/ai-cost-settlement-model": { actualCostNanoUsd } };
  const exports = {}; runInNewContext(code, { exports, require: name => mocks[name], process: { env: { NODE_ENV: "test" } }, Error, Date });
  return { api: exports, binding, reservation, state: () => dispatch };
}
test("administrator cache-write usage without persistent evidence stays UNKNOWN", async () => {
  const f = fixture(); f.reservation.area = "ADMIN"; f.reservation.modelId = "gpt-6-luna";
  const result = await f.api.saveAiEvidence(identity, f.binding.fingerprint, { ...evidence, responseModel: "gpt-6-luna" });
  assert.equal(result.state, "UNKNOWN"); assert.equal(f.state().actualNanoUsd, undefined);
});
test("verified mock evidence persists exact usage and integrity fingerprint before settlement", async () => {
  const f = fixture(), result = await f.api.saveAiEvidence(identity, f.binding.fingerprint, evidence);
  assert.equal(result.state, "RESPONSE_RECEIVED"); assert.equal(f.state().inputTokens, 100); assert.equal(f.state().outputTokens, 50);
  assert.equal(f.state().settlementFingerprint, f.api.evidenceHash(evidence)); assert.equal(f.state().state, "RESPONSE_RECEIVED");
  await assert.rejects(f.api.saveAiEvidence(identity, f.binding.fingerprint, evidence), /STATE_INVALID/);
});
test("missing usage and model mismatch remain UNKNOWN without zero cost", async () => {
  for (const change of [{ usage: null }, { responseModel: "other" }, { usage: { ...evidence.usage, cachedInputTokens: 101 } }]) {
    const f = fixture(); const result = await f.api.saveAiEvidence(identity, f.binding.fingerprint, { ...evidence, ...change });
    assert.equal(result.state, "UNKNOWN"); assert.equal(f.state().state, "UNKNOWN"); assert.equal(f.state().actualNanoUsd, undefined);
  }
});
test("wrong subject and fingerprint cannot store evidence", async () => {
  const f = fixture(); await assert.rejects(f.api.saveAiEvidence({ ...identity, subjectHash: "d".repeat(64) }, f.binding.fingerprint, evidence), /DENIED/);
  await assert.rejects(f.api.saveAiEvidence(identity, "0".repeat(64), evidence), /DENIED/); assert.equal(f.state().state, "DISPATCHING");
});
