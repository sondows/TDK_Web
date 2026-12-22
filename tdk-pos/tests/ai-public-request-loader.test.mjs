import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { DEFAULT_ASSISTANT_POLICY } from "../src/lib/ai-assistant-policy-model.ts";
import { buildPublicAiRequest, buildStaffPublicAiRequest } from "../src/lib/ai-public-request-model.ts";
const source = ts.transpileModule(readFileSync(new URL("../src/lib/ai-public-request.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function fixture(identity) {
  let loads = 0;
  const builder = { from: () => builder, where: () => builder, orderBy: () => builder, limit: async () => [] };
  const mocks = { "server-only": {}, "drizzle-orm": { and: (...x) => x, eq: (...x) => x, inArray: (...x) => x, isNull: (...x) => x, or: (...x) => x },
    "@/db": { db: { select: () => builder } }, "@/db/schema": { aiKnowledgeEntries: { enabled: "enabled", menuId: "menu", kind: "kind", title: "title", content: "content", sortOrder: "sort", entryId: "id" } },
    "@/lib/ai-assistant-policy": { getAssistantPolicy: async () => DEFAULT_ASSISTANT_POLICY },
    "@/lib/qr-menu-catalog": { loadQrMenuCatalog: async () => { loads++; return { menus: [{ menuId: 1, name: "공개", price: "1" }, { menuId: 2, name: "비공개", price: "2", qrCartOnly: true }] }; } },
    "@/lib/ai-public-request-model": { buildPublicAiRequest, buildStaffPublicAiRequest },
    "@/lib/ai-staff-identity": { resolveAiStaffIdentity: async () => identity } };
  const api = {}; runInNewContext(source, { exports: api, require: name => mocks[name], Promise, Error });
  return { api, loads: () => loads };
}
test("unauthenticated staff is denied before loading data", async () => {
  const f = fixture(null); await assert.rejects(f.api.prepareStaffPublicAiRequest("POS", { question: "메뉴", language: "ko" }), /STAFF_AUTH_REQUIRED/); assert.equal(f.loads(), 0);
});
test("staff request uses staff role and excludes cart-only menus", async () => {
  const f = fixture({ type: "STAFF", subjectId: 7, program: "POS" });
  const result = await f.api.prepareStaffPublicAiRequest("POS", { question: "메뉴", language: "ko" });
  assert.match(result.request.instructions, /직원의 업무/); assert.match(result.request.input, /공개/); assert.doesNotMatch(result.request.input, /비공개/);
});
