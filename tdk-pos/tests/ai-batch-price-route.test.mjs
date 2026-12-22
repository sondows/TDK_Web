import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const code = ts.transpileModule(readFileSync(new URL("../src/app/api/admin/ai/models/route.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function fixture({ denied = null, sameOrigin = true } = {}) {
  let calls = 0;
  class InputError extends Error {}
  class Conflict extends Error {}
  const mocks = {
    "@/lib/admin-auth": { requireOwnerSecurityAccess: async () => denied, getCurrentAdminStaff: async () => ({ staffId: 1 }) },
    "@/lib/host-access": { hasVerifiedExternalHttpsIngress: () => true, hasVerifiedLocalDevelopmentIngress: () => false },
    "@/lib/kds-device": { isSameOriginRequest: () => sameOrigin },
    "@/lib/ai-model-management": { ModelConflict: Conflict, ModelInputError: InputError, ModelNotFound: class extends Error {}, approveManualManagedPrice: async () => { calls++; return {}; }, listManagedModels: async () => ({ models: [] }), listCurrentDiscoveredModelIds: async () => [], registerManagedModel: async () => {}, updateManagedModel: async () => {}, setManagedModelEnabled: async () => { calls++; }, archiveManagedModel:async()=>{calls++;} },
    "@/lib/ai-model-safety-policy": { SafetyPolicyConflict: class extends Error {}, SafetyPolicyValidationError: class extends Error {}, saveManagedPriceCaps: async () => {} },
    "@/lib/ai-batch-price-management": { createBatchPriceDraft: async () => { calls++; return {}; }, approveBatchPrice: async () => { calls++; return {}; }, getBatchPriceStatus: async () => ({ status: "NO_PRICE" }) },
  };
  const exports = {}; runInNewContext(code, { exports, require: name => mocks[name], Response, URL, Error });
  const request = body => new Request("https://example.invalid/api/admin/ai/models", { method: "POST", headers: { origin: "https://example.invalid", "content-type": "application/json" }, body: JSON.stringify(body) });
  return { api: exports, request, calls: () => calls };
}
test("Batch price writes require the existing owner and reauthentication boundary", async () => {
  for (const status of [401, 403, 428]) {
    const f = fixture({ denied: Response.json({ success: false }, { status }) });
    assert.equal((await f.api.POST(f.request({ action: "approveBatchPrice", tariffType: "BATCH" }))).status, status); assert.equal(f.calls(), 0);
  }
  const cross = fixture({ sameOrigin: false });
  assert.equal((await cross.api.POST(cross.request({ action: "createBatchPriceDraft", tariffType: "BATCH" }))).status, 403); assert.equal(cross.calls(), 0);
});
test("model use switch requires owner access and a same-origin request", async () => {
  const denied = fixture({ denied: Response.json({ success:false }, { status:403 }) });
  assert.equal((await denied.api.POST(denied.request({ action:"setEnabled", enabled:true }))).status, 403);
  assert.equal(denied.calls(), 0);
  const cross = fixture({ sameOrigin:false });
  assert.equal((await cross.api.POST(cross.request({ action:"setEnabled", enabled:true }))).status, 403);
  assert.equal(cross.calls(), 0);
  const allowed = fixture();
  assert.equal((await allowed.api.POST(allowed.request({ action:"setEnabled", enabled:false }))).status, 200);
  assert.equal(allowed.calls(), 1);
});
test("model archive requires owner access and a same-origin request", async () => {
  const denied=fixture({denied:Response.json({success:false},{status:403})});
  assert.equal((await denied.api.POST(denied.request({action:"archive"}))).status,403);assert.equal(denied.calls(),0);
  const cross=fixture({sameOrigin:false});assert.equal((await cross.api.POST(cross.request({action:"archive"}))).status,403);assert.equal(cross.calls(),0);
  const f=fixture();assert.equal((await f.api.POST(f.request({action:"archive"}))).status,200);assert.equal(f.calls(),1);
});
test("Batch type cannot be sent through legacy Standard approval", async () => {
  const f = fixture(); assert.equal((await f.api.POST(f.request({ action: "approvePrice", tariffType: "BATCH" }))).status, 400); assert.equal(f.calls(), 0);
  assert.equal((await f.api.POST(f.request({ action: "approvePrice" }))).status, 200); assert.equal(f.calls(), 1);
});
