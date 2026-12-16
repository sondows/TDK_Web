import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const code = ts.transpileModule(readFileSync(new URL("../src/app/api/admin/ai/settings/route.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function harness(status, sameOrigin = true) {
  let mutations = 0;
  const mocks = {
    "@/lib/admin-auth": { requireOwnerSecurityAccess: async () => status ? Response.json({}, { status }) : null, getCurrentAdminStaff: async () => ({ staffId: 1 }) },
    "@/lib/host-access": { hasVerifiedExternalHttpsIngress: () => true, hasVerifiedLocalDevelopmentIngress: () => false },
    "@/lib/kds-device": { isSameOriginRequest: () => sameOrigin },
    "@/lib/ai-settings-model": { validStoredAiSettings: () => true },
    "@/lib/ai-settings": { AiSettingsConflict: class extends Error {}, AiSettingsValidationError: class extends Error {}, saveAiSettings: async () => { mutations++; }, getAiSettings: async () => ({}) },
    "@/lib/openai-api-settings": {}, "@/lib/ai-model-management": {},
  };
  const exports = {};
  runInNewContext(code, { exports, require: name => mocks[name], Response, URL, Number, Error });
  return { api: exports, mutations: () => mutations };
}
test("mocked security gate rejects unauthenticated, non-owner and missing reauthentication", async () => {
  for (const status of [401, 403, 428]) {
    const h = harness(status);
    assert.equal((await h.api.GET()).status, status);
    assert.equal((await h.api.PUT(new Request("https://example.test", { method: "PUT" }))).status, status);
    assert.equal(h.mutations(), 0);
  }
});
test("mocked owner authorization still requires a safe same-origin write", async () => {
  const h = harness(null, false);
  const result = await h.api.PUT(new Request("https://example.test", { method: "PUT", headers: { origin: "https://other.test" } }));
  assert.equal(result.status, 403); assert.equal(h.mutations(), 0);
});
