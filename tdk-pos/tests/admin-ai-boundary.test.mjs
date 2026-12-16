import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const code = ts.transpileModule(readFileSync(new URL("../src/lib/admin-ai-boundary.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function harness(staff) {
  let dbCalls = 0, networkCalls = 0;
  const mocks = { "server-only": {}, "drizzle-orm": { eq: () => ({}) }, "@/db": { db: { select: () => { dbCalls++; return { from: () => ({ where: async () => [] }) }; } } },
    "@/db/schema": {}, "@/lib/admin-auth": { getCurrentAdminStaff: async () => staff, isDesignatedOwnerStaff: async () => false }, "@/lib/admin-ai-settings-model": {} };
  const exports = {};
  runInNewContext(code, { exports, require: name => { if (!(name in mocks)) throw new Error(`unexpected import ${name}`); return mocks[name]; }, fetch: () => { networkCalls++; throw new Error("unexpected transport"); } });
  return { api: exports, calls: () => [dbCalls, networkCalls] };
}
test("fixed server entrypoints reject absent sessions and undesignated staff, even with OWNER role", async () => {
  for (const staff of [null, { staffId: 2, role: "STAFF" }, { staffId: 3, role: "OWNER" }]) {
    const h = harness(staff);
    const description = await h.api.prepareAdminDescriptionGeneration({ purpose: "ORDER", role: "OWNER", enabled: true, budgetEnforcementReady: true });
    const translation = await h.api.prepareAdminTranslation({ purpose: "ADMIN_DESCRIPTION_GENERATION", role: "OWNER" });
    assert.equal(description.purpose, "ADMIN_DESCRIPTION_GENERATION"); assert.equal(translation.purpose, "ADMIN_TRANSLATION");
    for (const result of [description, translation]) { assert.equal(result.allowed, false); assert.equal(result.area, "ADMIN"); assert.equal(result.reason, staff ? "OWNER_REQUIRED" : "AUTH_REQUIRED"); }
    assert.deepEqual(h.calls(), [0, 0]);
  }
});
