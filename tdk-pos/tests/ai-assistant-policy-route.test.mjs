import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { DEFAULT_ASSISTANT_POLICY, validAssistantPolicy } from "../src/lib/ai-assistant-policy-model.ts";

const code = ts.transpileModule(readFileSync(new URL("../src/app/api/admin/ai/assistant-policy/route.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function fixture({ denied = false, same = true, conflict = false } = {}) {
  const calls = [];
  const mocks = { "@/lib/admin-auth": { requireOwnerSecurityAccess: async () => denied ? Response.json({}, { status: 403 }) : null, getCurrentAdminStaff: async () => ({ staffId: 7 }) },
    "@/lib/host-access": { hasVerifiedExternalHttpsIngress: () => true, hasVerifiedLocalDevelopmentIngress: () => false }, "@/lib/kds-device": { isSameOriginRequest: () => same },
    "@/lib/ai-assistant-policy-model": { DEFAULT_ASSISTANT_POLICY, validAssistantPolicy },
    "@/lib/ai-assistant-policy": { getAssistantPolicyForSettings: async () => ({policy:DEFAULT_ASSISTANT_POLICY,sharedOutput:false,translationMaxOutputTokens:1000}), saveAssistantPolicy: async (...args) => { if (conflict) throw new Error("AI_POLICY_CONFLICT"); calls.push(args); } } };
  const api = {}; runInNewContext(code, { exports: api, require: name => mocks[name], Response, URL, Error });
  return { api, calls, request: body => new Request("https://example.test/", { method: "PUT", headers: { origin: "https://example.test" }, body: JSON.stringify(body) }) };
}
test("policy requires owner and same origin", async () => {
  for (const options of [{ denied: true }, { same: false }]) { const f = fixture(options); assert.equal((await f.api.PUT(f.request({}))).status, 403); assert.equal(f.calls.length, 0); }
});
test("restoring roles requires confirmation and preserves limits", async () => {
  const f = fixture(), policy = { ...DEFAULT_ASSISTANT_POLICY, tableLimit: 3, customerRole: "커스텀" };
  assert.equal((await f.api.PUT(f.request({ policy, restoreDefaults: true, confirmRestore: false }))).status, 400);
  assert.equal((await f.api.PUT(f.request({ policy, restoreDefaults: true, confirmRestore: true }))).status, 200);
  assert.equal(f.calls[0][0].tableLimit, 3); assert.equal(f.calls[0][0].customerRole, DEFAULT_ASSISTANT_POLICY.customerRole);
  const unlimited = { ...policy, tableUnlimited: true, externalUnlimited: false, staffUnlimited: false, staffDailyLimit: 7 };
  assert.equal((await f.api.PUT(f.request({ policy: unlimited, restoreDefaults: false, confirmRestore: false }))).status, 200);
  assert.deepEqual([f.calls[1][0].tableLimit, f.calls[1][0].tableUnlimited, f.calls[1][0].externalUnlimited, f.calls[1][0].staffDailyLimit], [3, true, false, 7]);
  assert.equal((await f.api.PUT(f.request({ policy: unlimited, restoreDefaults:false, confirmRestore:false,preserveOutputLimit:true }))).status,200);
  assert.equal(f.calls[2][2],true);
  const c = fixture({ conflict: true }); assert.equal((await c.api.PUT(c.request({ policy, restoreDefaults: false, confirmRestore: false }))).status, 409);
  assert.equal((await (await f.api.GET()).json()).enforcement, "NOT_ENFORCED");
});
