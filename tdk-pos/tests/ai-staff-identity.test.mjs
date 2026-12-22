import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
const source = ts.transpileModule(readFileSync(new URL("../src/lib/ai-staff-identity.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function fixture(pos, hos) {
  const mocks = { "server-only": {}, "@/lib/auth": { getCurrentStaff: async () => pos }, "@/lib/hos-auth": { getCurrentHosStaff: async () => hos } };
  const api = {}; runInNewContext(source, { exports: api, require: name => mocks[name], Number }); return api;
}
test("program-specific identity is derived from the existing staff authentication", async () => {
  const api = fixture({ staffId: 7, employeePinHash: "SECRET" }, null);
  const identity = await api.resolveAiStaffIdentity("POS"); assert.equal(identity.subjectId, 7); assert.equal(identity.type, "STAFF"); assert.equal(identity.employeePinHash, undefined);
  assert.equal(await api.resolveAiStaffIdentity("HOS"), null); assert.equal(await api.resolveAiStaffIdentity("ADMIN"), null);
});
