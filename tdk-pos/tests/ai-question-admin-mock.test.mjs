import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { DEFAULT_ASSISTANT_POLICY } from "../src/lib/ai-assistant-policy-model.ts";

const source = ts.transpileModule(readFileSync(new URL("../src/lib/ai-question-admin-mock.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function fixture({ denied = false, same = true, changed = false } = {}) {
  let calls = 0, policies = 0;
  const context = { modelId: "gpt-6-luna", priceVersion: 71, modelRevision: 4, keyGeneration: 3, outputTokenBound: 2048 };
  const mocks = {
    "server-only": {}, "node:crypto": { createHash }, "drizzle-orm/mysql2": { drizzle: () => ({}) },
    "@/db": { db: { transaction: async fn => fn({}) } },
    "@/lib/admin-auth": { requireOwnerSecurityAccess: async () => denied ? {} : null, getCurrentAdminStaff: async () => ({ staffId: 1 }), isDesignatedOwnerStaff: async () => true },
    "@/lib/host-access": { hasVerifiedExternalHttpsIngress: () => true, hasVerifiedLocalDevelopmentIngress: () => false },
    "@/lib/kds-device": { isSameOriginRequest: () => same },
    "@/lib/ai-cost-reservation-context": { getAdminCostContext: async () => { policies++; return { ...context, priceVersion: changed && policies > 1 ? 72 : 71 }; } },
    "@/lib/ai-assistant-policy": { getAssistantPolicy: async () => DEFAULT_ASSISTANT_POLICY },
    "@/lib/ai-dispatch-fingerprint": { canonicalRequestDigest: value => createHash("sha256").update(JSON.stringify(value)).digest("hex") },
    "@/lib/ai-access-counted-mock": { executeAccessCountedMock: async (input, verify, provider, options) => { const access = await verify(); assert.equal(access.type, "ADMIN"); await options.recheck({}); calls++; return { input, response: await provider() }; } },
  };
  const api = {}; runInNewContext(source, { exports: api, require: name => mocks[name], process: { env: { NODE_ENV: "test" } }, URL, Error, Buffer });
  const req = new Request("https://example.test/", { headers: { origin: "https://example.test" } });
  const input = { purpose: "ADMIN_TRANSLATION", idempotencyKey: "abcdefghijklmnop", instructions: "시스템 지시", input: "문장과 대화 이력" };
  const provider = async request => ({ success: true, usage: null, request });
  return { api, req, input, provider, calls: () => calls };
}
test("mock admin binds full input and output bound to approved context", async () => {
  const f = fixture();
  const out = await f.api.executeQuestionAdminMock(f.req, f.input, f.provider);
  assert.equal(out.input.priceVersion, 71); assert.equal(out.response.request.max_output_tokens, 1000); assert.equal(out.response.request.instructions, f.input.instructions); assert.equal(out.response.request.input, f.input.input); assert.ok(out.input.inputBytes > 0); assert.equal(f.calls(), 1);
});
test("auth, excess question length and changed policy fail before provider", async () => {
  for (const options of [{ denied: true }, { same: false }, { changed: true }]) {
    const f = fixture(options); await assert.rejects(f.api.executeQuestionAdminMock(f.req, f.input, f.provider)); assert.equal(f.calls(), 0);
  }
  const f = fixture(); await assert.rejects(f.api.executeQuestionAdminMock(f.req, { ...f.input, input: "가".repeat(501) }, f.provider), /QUESTION_TOO_LONG/); assert.equal(f.calls(), 0);
  await assert.rejects(f.api.executeQuestionAdminMock(f.req, { ...f.input, instructions: "가".repeat(70000) }, f.provider), /AI_CONTEXT_TOO_LARGE/); assert.equal(f.calls(), 0);
});
