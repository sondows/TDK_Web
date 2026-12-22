import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { actualCostNanoUsd } from "../src/lib/ai-cost-settlement-model.ts";
import { actualApprovedCacheCost } from "../src/lib/ai-admin-cache-cost.ts";
import { evidenceHash } from "../src/lib/ai-execution-evidence.ts";

const code = ts.transpileModule(readFileSync(new URL("../src/lib/ai-cost-settlement.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
test("persisted response evidence cannot be replaced by other usage or response IDs", async () => {
  const rTable = { requestId: "requestId" }, dTable = { requestId: "requestId" }, bTable = { periodKey: "periodKey", area: "area" };
  const subject = "a".repeat(64), fingerprint = "b".repeat(64);
  const reservation = { area: "CUSTOMER", periodKey: "2099-01", status: "RESERVED", transportState: "UNKNOWN", modelId: "synthetic" };
  const dispatch = { subjectHash: subject, fingerprint, state: "RESPONSE_RECEIVED", settlementFingerprint: "0".repeat(64) };
  let updates = 0;
  const tx = { select: () => ({ from: table => ({ where: () => { const rows = [table === rTable ? reservation : dispatch]; return { for: async () => rows, then: (yes, no) => Promise.resolve(rows).then(yes, no) }; } }) }), update: () => { updates++; throw Error("UNEXPECTED_UPDATE"); } };
  const mocks = { "server-only": {}, "node:crypto": { createHash }, "drizzle-orm": { eq: (...x) => x, and: (...x) => x }, "@/db": { db: { transaction: fn => fn(tx) } }, "@/db/schema": { aiCostReservations: rTable, aiDispatchRequests: dTable, aiBudgetPeriods: bTable }, "@/lib/ai-admin-cache-cost": { actualApprovedCacheCost }, "@/lib/ai-execution-evidence": { evidenceHash }, "@/lib/ai-cost-reservation": { lockedBudget: async (_tx, _period, area) => ({ area, reservedNanoUsd: "0" }), assertReservationTotals: async () => {}, transientDbLock: () => false }, "@/lib/ai-cost-settlement-model": { actualCostNanoUsd }, "@/lib/ai-dispatch-fingerprint": { isDispatchDigest: x => /^[a-f0-9]{64}$/.test(x) } };
  const exports = {}; runInNewContext(code, { exports, require: name => mocks[name], Error, Date, BigInt, process: { env: { NODE_ENV: "test" } } });
  const input = { requestId: "req_synthetic", subjectHash: subject, fingerprint, responseId: "res_synthetic", responseModel: "synthetic", usage: { inputTokens: 100, cachedInputTokens: 0, outputTokens: 1, reasoningTokens: 0, totalTokens: 101 } };
  await assert.rejects(exports.settleAiCost(input), /SETTLEMENT_CONFLICT/); assert.equal(updates, 0);
  dispatch.state = "UNKNOWN"; dispatch.responseId = "old_response"; dispatch.responseModel = "synthetic";
  await assert.rejects(exports.settleAiCost(input), /SETTLEMENT_CONFLICT/); assert.equal(updates, 0);
});
test("legacy administrator cache-write usage remains unknown without changing budget", async () => {
  const rTable = { requestId: "requestId" }, dTable = { requestId: "requestId" }, bTable = { periodKey: "periodKey", area: "area" };
  const subject = "a".repeat(64), fingerprint = "b".repeat(64);
  const reservation = { area: "ADMIN", periodKey: "2099-01", status: "RESERVED", transportState: "UNKNOWN", modelId: "gpt-6-luna" };
  const dispatch = { subjectHash: subject, fingerprint, state: "DISPATCHING", chargesVerified: 1, cacheStatus: "PRICED", cachedInputUsd: "0.1" };
  let budgetUpdates = 0;
  const tx = { select: () => ({ from: table => ({ where: () => { const rows = [table === rTable ? reservation : dispatch]; return { for: async () => rows, then: (yes, no) => Promise.resolve(rows).then(yes, no) }; } }) }),
    update: table => ({ set: value => ({ where: async () => { if (table === bTable) budgetUpdates++; else Object.assign(dispatch, value); } }) }) };
  const mocks = { "server-only": {}, "node:crypto": { createHash }, "drizzle-orm": { eq: (...x) => x, and: (...x) => x }, "@/db": { db: { transaction: fn => fn(tx) } }, "@/db/schema": { aiCostReservations: rTable, aiDispatchRequests: dTable, aiBudgetPeriods: bTable }, "@/lib/ai-admin-cache-cost": { actualApprovedCacheCost }, "@/lib/ai-execution-evidence": { evidenceHash }, "@/lib/ai-cost-reservation": { lockedBudget: async (_tx, _period, area) => ({ area, reservedNanoUsd: "0" }), assertReservationTotals: async () => {}, transientDbLock: () => false }, "@/lib/ai-cost-settlement-model": { actualCostNanoUsd }, "@/lib/ai-dispatch-fingerprint": { isDispatchDigest: x => /^[a-f0-9]{64}$/.test(x) } };
  const exports = {}; runInNewContext(code, { exports, require: name => mocks[name], Error, Date, BigInt, process: { env: { NODE_ENV: "test" } } });
  const result = await exports.settleAiCost({ requestId: "req_synthetic", subjectHash: subject, fingerprint, responseId: "res_synthetic", responseModel: "gpt-6-luna", usage: { inputTokens: 100, cachedInputTokens: 0, outputTokens: 1, reasoningTokens: 0, totalTokens: 101 } });
  assert.equal(result.status, "UNKNOWN"); assert.equal(result.actualNanoUsd, null); assert.equal(budgetUpdates, 0); assert.equal(reservation.status, "RESERVED");
});
