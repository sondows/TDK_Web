import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { parseKnowledgeInput } from "../src/lib/ai-knowledge-model.ts";
import { parseKnowledgeLocalizationPatch } from "../src/lib/ai-knowledge-localization-model.ts";

const source = readFileSync(new URL("../src/lib/ai-knowledge.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function harness() {
  let entries = [], audit = [], failAudit = false;
  const schema = { aiKnowledgeEntries: { entryId: "entryId", kind: "kind", menuId: "menuId" },
    auditLogs: {}, menus: { menuId: "menuId" } };
  const db = { transaction: async fn => {
    const working = structuredClone(entries), history = structuredClone(audit);
    const tx = {
      select: () => ({ from: table => ({ where: condition => ({ for: async () => {
        if (table === schema.menus) return condition[2] === 10 ? [{ id: 10 }] : [];
        const conditions = condition[0] === "and" ? condition.slice(1) : [condition];
        return working.filter(row => conditions.every(([, key, value]) => row[key] === value)).map(row => ({ ...row, id: row.entryId }));
      } }) }) }),
      insert: table => ({ values: value => {
        if (table === schema.auditLogs) { if (failAudit) throw new Error("audit failed"); history.push(value); return Promise.resolve(); }
        const row = { ...value, entryId: working.length + 1, revision: 0 }; working.push(row);
        return { $returningId: async () => [{ entryId: row.entryId }] };
      } }),
      update: () => ({ set: values => ({ where: async condition => {
        const row = working.find(item => item.entryId === condition[2]); Object.assign(row, values);
      } }) }),
    };
    const result = await fn(tx); entries = working; audit = history; return result;
  } };
  const exports = {}, mocks = { "server-only": {}, "drizzle-orm": { eq: (key, value) => ["eq", key, value], and: (...parts) => ["and", ...parts] },
    "@/db": { db }, "@/db/schema": schema, "@/lib/ai-knowledge-model": { parseKnowledgeInput },
    "@/lib/ai-knowledge-localization-model": { parseKnowledgeLocalizationPatch },
    "@/lib/ai-knowledge-localization": { KnowledgeLocalizationConflict: class extends Error {}, saveKnowledgeSourcesInTransaction: async () => {} },
    "@/lib/store-info": {}, "@/lib/qr-title-settings": {} };
  runInNewContext(code, { exports, require: name => mocks[name], Error, Number, JSON, Date });
  return { api: exports, rows: () => entries, audit: () => audit, failAudit: () => { failAudit = true; } };
}
const faq = { kind: "FAQ", category: "기타", menuId: null, title: "질문", content: "확인한 답변", foodDetails: null, enabled: false, sortOrder: 0 };
test("FAQ create, edit and disable retain revisions and reject stale updates", async () => {
  const h = harness(), created = await h.api.saveKnowledge(faq, null, null, 7);
  await h.api.saveKnowledge({ ...faq, enabled: true }, created.entryId, 0, 7);
  await assert.rejects(h.api.saveKnowledge(faq, created.entryId, 0, 7), h.api.KnowledgeConflict);
  await h.api.saveKnowledge(faq, created.entryId, 1, 7);
  assert.equal(h.rows()[0].revision, 2); assert.equal(h.rows()[0].enabled, 0); assert.equal(h.audit().length, 3);
});
test("food guidance checks the existing menu and does not duplicate it", async () => {
  const h = harness(), food = { ...faq, kind: "FOOD", menuId: 10, foodDetails: { allergyStatus: "UNKNOWN" } };
  await assert.rejects(h.api.saveKnowledge({ ...food, menuId: 999 }, null, null, 7), h.api.KnowledgeValidationError);
  await h.api.saveKnowledge(food, null, null, 7);
  await assert.rejects(h.api.saveKnowledge(food, null, null, 7), h.api.KnowledgeConflict);
  assert.equal(h.rows().length, 1);
});
test("audit failure rolls back the entry transaction", async () => {
  const h = harness(); h.failAudit();
  await assert.rejects(h.api.saveKnowledge(faq, null, null, 7), /audit failed/);
  assert.equal(h.rows().length, 0);
});
