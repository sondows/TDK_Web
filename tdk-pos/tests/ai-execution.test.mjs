import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { canonicalRequestDigest } from "../src/lib/ai-dispatch-fingerprint.ts";
import { createHash } from "node:crypto";
import { prepareCountedAdminMock } from "../src/lib/ai-admin-token-preflight.ts";

const code = ts.transpileModule(readFileSync(new URL("../src/lib/ai-execution.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const input = { requestId: "11111111-1111-4111-8111-111111111111", purpose: "ORDER", actorStaffId: null, inputTokenBound: 100, subjectHash: "a".repeat(64), idempotencyHash: "b".repeat(64), payload: { text: "synthetic" } };
const evidence = { responseId: "res_synthetic", responseModel: "synthetic", usage: { inputTokens: 100, cachedInputTokens: 40, outputTokens: 50, reasoningTokens: 10, totalTokens: 150 } };
function fixture(modelId = "synthetic", outputBound = 500) {
  let record = null, providerCalls = 0, reserved = 0, settled = 0, fail = "", policyCalls = 0, actor = 1, owner = true;
  const budgets = { GLOBAL: { reserved: 0, spent: 0 }, ADMIN: { reserved: 0, spent: 0 }, CUSTOMER: { reserved: 0, spent: 0 } };
  const deps = {
    "server-only": {}, "node:crypto": { createHash }, "@/lib/admin-auth": { getCurrentAdminStaff: async () => actor === null ? null : ({ staffId: actor }), isDesignatedOwnerStaff: async () => owner }, "@/lib/ai-admin-token-preflight": { prepareCountedAdminMock }, "@/lib/ai-dispatch-fingerprint": { canonicalRequestDigest },
    "@/lib/ai-cost-reservation": { reserveAiCost: async x => { if (fail === "reserve") throw Error("FAIL"); if (!record) { const area = x.purpose.startsWith("ADMIN_") ? "ADMIN" : "CUSTOMER"; record = { state: "RESERVED", fingerprint: "f".repeat(64), modelId, outputTokenBound: outputBound, actualNanoUsd: null, evidence: null, digest: x.dispatch.requestDigest, inputTokenBound: x.inputTokenBound, actorStaffId: x.actorStaffId, subjectHash: x.dispatch.subjectHash, area }; budgets.GLOBAL.reserved += 200000; budgets[area].reserved += 200000; reserved++; } return { duplicate: reserved !== 1 }; } },
    "@/lib/ai-dispatch-claim": { acquireAiDispatch: async () => { if (fail === "claim") throw Error("FAIL"); if (record.state !== "RESERVED") return { acquired: false, state: record.state }; record.state = "DISPATCHING"; return { acquired: true, state: "DISPATCHING" }; } },
    "@/lib/ai-execution-evidence": {
      readAiExecution: async x => { if (!record) return null; if (record.digest !== x.requestDigest) throw Error("EXECUTION_CONFLICT"); return { ...record }; },
      saveAiEvidence: async (_i, _f, e) => { if (fail === "save") throw Error("FAIL"); if (!e.usage || e.responseModel !== "synthetic" || e.usage.inputTokens < 0) { record.state = "UNKNOWN"; return { state: "UNKNOWN" }; } record.state = "RESPONSE_RECEIVED"; record.evidence = structuredClone({ responseId: e.responseId, responseModel: e.responseModel, usage: e.usage }); return { state: record.state }; },
      markAiExecutionUnknown: async () => { record.state = "UNKNOWN"; },
    },
    "@/lib/ai-cost-settlement": { settleAiCost: async x => { if (fail === "settle") throw Error("FAIL"); if (record.state !== "SETTLED") { record.state = "SETTLED"; record.actualNanoUsd = fail === "overrun" ? "500000" : "114000"; for (const key of ["GLOBAL", record.area]) { budgets[key].reserved -= 200000; budgets[key].spent += Number(record.actualNanoUsd); } settled++; } if (fail === "afterCommit") throw Error("FAIL"); return { status: "SETTLED", actualNanoUsd: record.actualNanoUsd, overrun: fail === "overrun", usage: x.usage }; } },
  };
  const instance = (env = "test") => { const exports = {}; runInNewContext(code, { exports, require: name => deps[name], process: { env: { NODE_ENV: env } }, Error }); return exports.executeStandardMock; };
  const adminInstance = (env = "test") => { const exports = {}; runInNewContext(code, { exports, require: name => deps[name], process: { env: { NODE_ENV: env } }, Error, Buffer }); return exports.executeAdminMock; };
  const provider = async () => { providerCalls++; if (["timeout", "lost", "provider"].includes(fail)) throw Error("PROVIDER_FAILURE"); return structuredClone(evidence); };
  const policy = async () => { policyCalls++; if (fail === "policy") throw Error("DENIED"); };
  return { instance, adminInstance, provider, policy, counts: () => ({ providerCalls, reserved, settled, policyCalls }), state: () => record, budgets: () => budgets, setFail: x => { fail = x; }, setActor: x => { actor = x; }, setOwner: x => { owner = x; } };
}
test("admin mock derives its subject from the authenticated owner and remains test-only", async () => {
  const input = { purpose: "ADMIN_TRANSLATION", idempotencyKey: "synthetic_request_12345", payload: { text: "synthetic" }, actorStaffId: 999, subjectHash: "f".repeat(64) };
  const f = fixture(); assert.equal((await f.adminInstance()(input, f.provider)).status, "SETTLED");
  assert.equal(f.counts().providerCalls, 1);
  assert.equal(f.state().actorStaffId, 1); assert.notEqual(f.state().subjectHash, input.subjectHash);
  const unauthenticated = fixture(); unauthenticated.setActor(null); await assert.rejects(unauthenticated.adminInstance()(input, unauthenticated.provider), /ADMIN_AUTH_REQUIRED/);
  const regular = fixture(); regular.setOwner(false); await assert.rejects(regular.adminInstance()(input, regular.provider), /ADMIN_AUTH_REQUIRED/);
  await assert.rejects(f.adminInstance("production")(input, f.provider), /MOCK_EXECUTION_DISABLED/);
  const oversized = fixture(); await assert.rejects(oversized.adminInstance()({ ...input, payload: { text: "x".repeat(5000) } }, oversized.provider), /MOCK_INPUT_TOO_LARGE/);
  const bounded = fixture(); await bounded.adminInstance()(input, async value => { assert.equal(value.maxOutputTokens, 500); return evidence; });
});
test("counted mock carries official-shaped count and reserved output bound to the provider", async () => {
  const previousEnvironment = process.env.NODE_ENV; process.env.NODE_ENV = "test";
  try {
  const f = fixture("gpt-6-luna", 2048), payload = { model: "gpt-6-luna", instructions: "Translate", input: "김치" };
  const result = await f.adminInstance()({ purpose: "ADMIN_TRANSLATION", idempotencyKey: "synthetic_count_12345", payload }, async request => {
    assert.equal(request.modelId, "gpt-6-luna"); assert.equal(request.maxOutputTokens, 2048); assert.equal(request.payload.max_output_tokens, 2048);
    return { ...evidence, responseModel: "synthetic" };
  }, async request => { assert.deepEqual(request, payload); return { object: "response.input_tokens", input_tokens: 4096 }; });
  assert.equal(result.status, "SETTLED"); assert.equal(f.state().inputTokenBound, 4096);
  const bad = fixture("gpt-6-luna", 2048);
  await assert.rejects(bad.adminInstance()({ purpose: "ADMIN_TRANSLATION", idempotencyKey: "synthetic_count_12345", payload }, bad.provider,
    async () => ({ object: "response.input_tokens", input_tokens: 4097 })), /INPUT_TOKEN_COUNT_UNVERIFIED_OR_LIMIT/);
  assert.equal(bad.counts().reserved, 0);
  } finally { if (previousEnvironment === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previousEnvironment; }
});
test("mock flow reserves, acquires, calls once, and settles once for customer and admin", async () => {
  for (const purpose of ["ORDER", "ADMIN_TRANSLATION"]) {
    const f = fixture(), execute = f.instance();
    const result = await execute({ ...input, purpose }, f.provider, f.policy); assert.equal(result.status, "SETTLED");
    assert.equal((await f.instance()({ ...input, purpose }, f.provider, f.policy)).state, "SETTLED");
    assert.deepEqual(f.counts(), { providerCalls: 1, reserved: 1, settled: 1, policyCalls: 3 });
    assert.equal(f.budgets().GLOBAL.spent, 114000); assert.equal(f.budgets()[purpose === "ORDER" ? "CUSTOMER" : "ADMIN"].spent, 114000);
    assert.equal(f.budgets()[purpose === "ORDER" ? "ADMIN" : "CUSTOMER"].spent, 0); assert.equal(f.budgets().GLOBAL.reserved, 0);
    await assert.rejects(execute({ ...input, purpose, payload: { text: "changed" } }, f.provider, f.policy), /EXECUTION_CONFLICT/);
  }
});
test("failed policy or reservation never sends; claim failure leaves reservation", async () => {
  for (const fail of ["policy", "reserve", "claim"]) { const f = fixture(); f.setFail(fail); await assert.rejects(f.instance()(input, f.provider, f.policy)); assert.equal(f.counts().providerCalls, 0); if (fail === "claim") assert.equal(f.state().state, "RESERVED"); }
});
test("a policy change after reservation blocks claim and leaves funds reserved", async () => {
  const f = fixture(); let checks = 0;
  await assert.rejects(f.instance()(input, f.provider, async () => { checks++; if (checks === 2) throw Error("DENIED_BEFORE_CLAIM"); }), /DENIED_BEFORE_CLAIM/);
  assert.equal(f.state().state, "RESERVED"); assert.equal(f.counts().providerCalls, 0); assert.equal(f.budgets().GLOBAL.reserved, 200000);
});
test("transport uncertainty and evidence-save failure never cause retransmission", async () => {
  for (const fail of ["timeout", "lost", "provider", "save"]) { const f = fixture(); f.setFail(fail); const execute = f.instance(); assert.equal((await execute(input, f.provider, f.policy)).state, "UNKNOWN"); f.setFail(""); await f.instance()(input, f.provider, f.policy); assert.equal(f.counts().providerCalls, 1); assert.equal(f.counts().settled, 0); assert.equal(f.budgets().GLOBAL.reserved, 200000); }
});
test("saved evidence allows settlement-only retry; commit response loss does not resend", async () => {
  for (const fail of ["settle", "afterCommit"]) { const f = fixture(); f.setFail(fail); assert.equal((await f.instance()(input, f.provider, f.policy)).state, "RESPONSE_RECEIVED"); f.setFail(""); await f.instance()(input, f.provider, f.policy); assert.equal(f.counts().providerCalls, 1); assert.equal(f.counts().settled, 1); }
});
test("usage missing, invalid, wrong model, released and production mode fail closed", async () => {
  for (const modification of [{ usage: null }, { usage: { ...evidence.usage, inputTokens: -1 } }, { responseModel: "other" }]) { const f = fixture(); await f.instance()(input, async () => ({ ...evidence, ...modification }), f.policy); assert.equal(f.state().state, "UNKNOWN"); }
  const f = fixture(); await assert.rejects(f.instance("production")(input, f.provider, f.policy), /MOCK_EXECUTION_DISABLED/); assert.equal(f.counts().providerCalls, 0);
});
test("simultaneous duplicate calls allow one mock transmission", async () => {
  const f = fixture(); let release;
  const gate = new Promise(resolve => { release = resolve; });
  let calls = 0;
  const provider = async () => { calls++; await gate; return evidence; };
  const first = f.instance()(input, provider, f.policy), second = f.instance()(input, provider, f.policy);
  await new Promise(resolve => setTimeout(resolve, 0)); release(); await Promise.all([first, second]);
  assert.equal(calls, 1); assert.equal(f.counts().settled, 1);
});
test("overrun result is returned independently from mock generation success", async () => {
  const f = fixture(); f.setFail("overrun"); const result = await f.instance()(input, f.provider, f.policy);
  assert.equal(result.overrun, true); assert.equal(result.actualNanoUsd, "500000"); assert.equal(f.counts().providerCalls, 1);
});
test("business-invalid result still settles; replay does not invent a stored result", async () => {
  const f = fixture(); const first = await f.instance()(input, async () => ({ ...evidence, completionStatus: "completed", generatedResult: "not-valid-json" }), f.policy);
  assert.equal(first.status, "SETTLED"); assert.equal(first.generatedResult, "not-valid-json"); assert.equal(f.counts().settled, 1);
  const replay = await f.instance()(input, f.provider, f.policy); assert.equal(replay.state, "SETTLED"); assert.equal(replay.generatedResult, null);
});
test("incomplete or unconfirmed generated content is discarded while usage is settled", async () => {
  for (const completionStatus of ["incomplete", undefined]) {
    const f = fixture(); const result = await f.instance()(input, async () => ({ ...evidence, completionStatus, generatedResult: "partial" }), f.policy);
    assert.equal(result.status, "SETTLED"); assert.equal(result.generatedResult, null);
    assert.equal(result.resultStatus, completionStatus ?? "unconfirmed"); assert.equal(f.counts().settled, 1);
  }
});
test("reservation and provider use an immutable snapshot of the complete mock payload", async () => {
  const f = fixture(), payload = { instructions: "지시", input: "原文" }; let checks = 0;
  const result = await f.instance()({ ...input, payload }, async value => {
    assert.equal(value.payload.instructions, "지시"); assert.equal(value.payload.input, "原文");
    assert.equal(Object.isFrozen(value.payload), true); return evidence;
  }, async () => { if (++checks === 2) { payload.instructions = "changed"; payload.input = "changed"; } });
  assert.equal(result.status, "SETTLED");
});
test("mock fingerprints include instructions and multilingual input", async () => {
  for (const text of ["김치찌개", "spicy soup", "キムチチゲ", "泡菜汤", "泡菜湯"]) {
    const f = fixture(); const payload = { instructions: "Translate faithfully", input: text, extra: "매장 안내" };
    await f.adminInstance()({ purpose: "ADMIN_TRANSLATION", idempotencyKey: "synthetic_language_123", payload }, async value => {
      assert.equal(value.payload.input, text); assert.equal(value.payload.instructions, payload.instructions); assert.equal(value.payload.extra, payload.extra); return evidence;
    });
    assert.equal(f.state().digest, canonicalRequestDigest(payload));
    assert.notEqual(f.state().digest, canonicalRequestDigest({ ...payload, instructions: "Different instructions" }));
  }
});
test("a prior dispatch or release stays blocked in a new instance", async () => {
  for (const state of ["DISPATCHING", "RELEASED"]) {
    const f = fixture(); f.setFail("claim"); await assert.rejects(f.instance()(input, f.provider, f.policy));
    f.state().state = state; f.setFail(""); assert.equal((await f.instance()(input, f.provider, f.policy)).state, state); assert.equal(f.counts().providerCalls, 0);
  }
});
