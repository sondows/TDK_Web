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
  const entries = [
    { id:1, purpose:"CUSTOMER_ROLE", enabled:1, sort:20, title:"Customer second", content:"Second" },
    { id:2, purpose:"STAFF_ROLE", enabled:1, sort:0, title:"Staff only", content:"Translation" },
    { id:3, purpose:"CUSTOMER_ROLE", enabled:0, sort:0, title:"Disabled", content:"Disabled role" },
    { id:4, purpose:"CUSTOMER_ROLE", enabled:1, sort:10, title:"Customer first", content:"First" },
    { id:5, purpose:"STORE_INFO", enabled:1, sort:0, title:"Store hours", content:"Open", kind:"GUIDE", menu:null },
  ];
  function select(fields) {
    let filtered = entries;
    return {
      from() { return this; },
      where(predicate) { filtered = filtered.filter(predicate); return this; },
      orderBy(sort, id) { filtered.sort((a,b) => a[sort]-b[sort] || a[id]-b[id]); return this; },
      async limit(count) { return filtered.slice(0,count).map(row => Object.fromEntries(Object.entries(fields).map(([k,v]) => [k,row[v]]))); },
    };
  }
  const mocks = { "server-only": {}, "drizzle-orm": { and: (...x) => row => x.every(fn => fn(row)), eq: (k,v) => row => row[k] === v,
    inArray: (k,v) => row => v.includes(row[k]), isNull: k => row => row[k] === null, or: (...x) => row => x.some(fn => fn(row)) },
    "@/db": { db: { select } }, "@/db/schema": { aiKnowledgeEntries: { purpose:"purpose", enabled: "enabled", menuId: "menu", kind: "kind", title: "title", content: "content", sortOrder: "sort", entryId: "id" } },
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
test("staff request uses only staff roles and does not load public menus", async () => {
  const f = fixture({ type: "STAFF", subjectId: 7, program: "POS" });
  const result = await f.api.prepareStaffPublicAiRequest("POS", { question: "메뉴", language: "ko" });
  assert.match(result.request.instructions, /Staff only/);
  assert.doesNotMatch(result.request.instructions, /Customer|Store hours/);
  assert.deepEqual(JSON.parse(result.request.input), { question:"메뉴" });
  assert.equal(f.loads(), 0);
});
test("customer request separates active ordered instructions from public reference data", async () => {
  const { api } = fixture(null);
  const prompt = await api.preparePublicAiRequest({ question:"메뉴", language:"ko" });
  assert.match(prompt.instructions, /Customer first[\s\S]+Customer second/);
  assert.doesNotMatch(prompt.instructions, /Disabled|Staff only|Store hours/);
  const input = JSON.parse(prompt.input);
  assert.deepEqual(input.publicKnowledgeData.map(item => item.title), ["Store hours"]);
  assert.deepEqual(input.publicMenuData.map(item => item.name), ["공개"]);
});
