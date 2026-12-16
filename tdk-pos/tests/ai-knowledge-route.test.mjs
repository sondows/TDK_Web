import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("../src/app/api/admin/ai/knowledge/route.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function route({ staff = { staffId: 123, role: "STAFF" }, sameOrigin = true, externalIngress = true } = {}) {
  const calls = [];
  class KnowledgeConflict extends Error {}
  class KnowledgeValidationError extends Error {}
  class KnowledgeNotFound extends Error {}
  const exports = {};
  const mocks = {
    "@/lib/admin-auth": { getCurrentAdminStaff: async () => staff },
    "@/lib/host-access": { hasVerifiedExternalHttpsIngress: () => externalIngress, hasVerifiedLocalDevelopmentIngress: () => false },
    "@/lib/kds-device": { isSameOriginRequest: () => sameOrigin },
    "@/lib/ai-knowledge": { KnowledgeConflict, KnowledgeValidationError, KnowledgeNotFound,
      listKnowledgeForAdmin: async () => ({ entries: [] }), saveKnowledge: async (...args) => { calls.push(args); return { entryId: 1 }; } },
  };
  runInNewContext(code, { exports, require: name => mocks[name], Response, URL, Error, Number, Array });
  return { api: exports, calls };
}
test("missing or invalid ADM session does not reach knowledge service", async () => {
  const h = route({ staff: null });
  assert.equal((await h.api.GET()).status, 401);
  assert.equal((await h.api.POST(new Request("https://example.test", { method: "POST" }))).status, 401);
  assert.equal(h.calls.length, 0);
});
test("ADM staff can read and save without owner reauthentication; writes use the session actor", async () => {
  const body = JSON.stringify({ entry: { title: "x", staffId: 999 }, entryId: null, revision: null, staffId: 999 });
  const request = () => new Request("https://example.test", { method: "POST", headers: { origin: "https://example.test" }, body });
  const denied = route({ sameOrigin: false }); assert.equal((await denied.api.POST(request())).status, 403); assert.equal(denied.calls.length, 0);
  const untrusted = route({ externalIngress: false }); assert.equal((await untrusted.api.POST(request())).status, 403); assert.equal(untrusted.calls.length, 0);
  const allowed = route(); assert.equal((await allowed.api.GET()).status, 200); assert.equal((await allowed.api.POST(request())).status, 200); assert.equal(allowed.calls[0][3], 123);
  const owner = route({ staff: { staffId: 456, role: "OWNER" } }); assert.equal((await owner.api.POST(request())).status, 200); assert.equal(owner.calls[0][3], 456);
});
test("localized source patch is passed to the existing authenticated save boundary", async () => {
  const h = route();
  const localizationSources = { title: { text: "question", revision: 0 }, content: { text: "answer", revision: 1 } };
  const request = new Request("https://example.test", { method: "POST", headers: { origin: "https://example.test" }, body: JSON.stringify({ entry: {}, entryId: 4, revision: 3, localizationSources }) });
  assert.equal((await h.api.POST(request)).status, 200);
  assert.deepEqual(h.calls[0][4], localizationSources);
  assert.equal(h.calls[0][3], 123);
});
