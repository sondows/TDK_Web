import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as model from "../src/lib/ai-knowledge-localization-model.ts";
import { MENU_TRANSLATION_LOCALES } from "../src/lib/menu-localization-model.ts";

const code = ts.transpileModule(readFileSync(new URL("../src/lib/ai-knowledge-localization.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function setup() {
  const entries = [{ entryId: 1, kind: "FAQ", title: "question", content: "answer", foodDetails: null, enabled: 1 }];
  let sources = [], translations = [], audits = [], failAudit = false;
  const schema = { aiKnowledgeEntries: { entryId: "entryId" }, aiKnowledgeLocalizationSources: { entryId: "entryId", fieldCode: "fieldCode" }, aiKnowledgeLocalizationEntries: { entryId: "entryId", fieldCode: "fieldCode", localeCode: "localeCode" }, auditLogs: {} };
  const db = { transaction: async fn => {
    const sourceRows = structuredClone(sources), translationRows = structuredClone(translations), auditRows = structuredClone(audits);
    const getRows = table => table === schema.aiKnowledgeEntries ? entries : table === schema.aiKnowledgeLocalizationSources ? sourceRows : translationRows;
    const matches = (row, condition) => (condition[0] === "and" ? condition.slice(1) : [condition]).every(([, key, value]) => row[key] === value);
    const tx = {
      select: () => ({ from: table => ({ where: condition => ({ for: async () => getRows(table).filter(row => matches(row, condition)) }) }) }),
      insert: table => ({ values: value => {
        if (table === schema.auditLogs) { if (failAudit) throw new Error("AUDIT_FAILED"); auditRows.push(value); return Promise.resolve(); }
        return { onDuplicateKeyUpdate: async ({ set }) => {
          const rows = getRows(table); const current = rows.find(row => row.entryId === value.entryId && row.fieldCode === value.fieldCode && (table === schema.aiKnowledgeLocalizationSources || row.localeCode === value.localeCode));
          if (current) Object.assign(current, set); else rows.push({ ...value });
        } };
      } }),
      update: table => ({ set: values => ({ where: async condition => { const row = getRows(table).find(item => matches(item, condition)); Object.assign(row, values); } }) }),
    };
    const result = await fn(tx); sources = sourceRows; translations = translationRows; audits = auditRows; return result;
  } };
  const mocks = { "server-only": {}, "drizzle-orm": { eq: (key, value) => ["eq", key, value], and: (...parts) => ["and", ...parts] }, "@/db": { db }, "@/db/schema": schema,
    "@/lib/menu-localization-model": { MENU_TRANSLATION_LOCALES }, "@/lib/ai-knowledge-localization-model": model };
  const exports = {};
  runInNewContext(code, { exports, require: name => mocks[name], Error, Number, Date, TextEncoder });
  return { api: exports, db, entries, translations: () => translations, failAudit: () => { failAudit = true; } };
}
test("manual translations are independent, protected and stale when their source changes", async () => {
  const h = setup();
  for (const locale of MENU_TRANSLATION_LOCALES) {
    const current = await h.api.readKnowledgeTranslation(1, "content", locale);
    const saved = await h.api.saveKnowledgeTranslation({ entryId: 1, field: "content", locale, text: locale, expectedSourceHash: current.sourceHash, expectedRevision: 0, actorId: 7, manuallyEdited: true });
    assert.equal(saved.state, "CURRENT"); assert.equal(saved.translatedText, locale);
  }
  const current = await h.api.readKnowledgeTranslation(1, "content", "en");
  await assert.rejects(h.api.saveKnowledgeTranslation({ entryId: 1, field: "content", locale: "en", text: "auto", expectedSourceHash: current.sourceHash, expectedRevision: 1, actorId: 7, manuallyEdited: false }), /MANUAL_TRANSLATION_PROTECTED/);
  h.entries[0].content = "new answer";
  assert.equal((await h.api.readKnowledgeTranslation(1, "content", "en")).state, "STALE");
  assert.equal(await h.api.readEnabledKnowledgeForLanguage(1, "content", "en"), "new answer");
  h.entries[0].enabled = 0;
  assert.equal(await h.api.readEnabledKnowledgeForLanguage(1, "content", "en"), null);
});
test("revision tombstone and audit failure preserve previous data", async () => {
  const h = setup(); const original = await h.api.readKnowledgeTranslation(1, "title", "ja");
  await h.api.saveKnowledgeTranslation({ entryId: 1, field: "title", locale: "ja", text: "translated", expectedSourceHash: original.sourceHash, expectedRevision: 0, actorId: 7, manuallyEdited: true });
  await h.api.deleteKnowledgeTranslation({ entryId: 1, field: "title", locale: "ja", expectedRevision: 1, actorId: 7 });
  assert.equal((await h.api.readKnowledgeTranslation(1, "title", "ja")).revision, 2);
  await assert.rejects(h.api.saveKnowledgeTranslation({ entryId: 1, field: "title", locale: "ja", text: "old", expectedSourceHash: original.sourceHash, expectedRevision: 0, actorId: 7, manuallyEdited: true }), /REVISION_CONFLICT/);
  h.failAudit();
  await assert.rejects(h.api.saveKnowledgeTranslation({ entryId: 1, field: "title", locale: "ja", text: "new", expectedSourceHash: original.sourceHash, expectedRevision: 2, actorId: 7, manuallyEdited: true }), /AUDIT_FAILED/);
  assert.equal(h.translations()[0].revision, 2); assert.equal(h.translations()[0].translatedText, "");
});
test("FAQ source patches preserve independent values and reject stale revisions", async () => {
  const h = setup();
  await h.db.transaction(tx => h.api.saveKnowledgeSourcesInTransaction(tx, 1, { title: { text: "foreign question", revision: 0 }, content: { text: "foreign answer", revision: 0 } }, 7));
  assert.equal((await h.api.readKnowledgeTranslation(1, "title", "en")).source, "foreign question");
  assert.equal((await h.api.readKnowledgeTranslation(1, "content", "en")).source, "foreign answer");
  await assert.rejects(h.db.transaction(tx => h.api.saveKnowledgeSourcesInTransaction(tx, 1, { content: { text: "stale", revision: 0 } }, 7)), /REVISION_CONFLICT/);
  await h.db.transaction(tx => h.api.saveKnowledgeSourcesInTransaction(tx, 1, { content: { text: null, revision: 1 } }, 7));
  assert.equal((await h.api.readKnowledgeTranslation(1, "content", "en")).source, "answer");
  assert.equal((await h.api.readKnowledgeTranslation(1, "title", "en")).source, "foreign question");
});
test("FAQ answer translation includes the effective question as context", async () => {
  const h = setup();
  const before = await h.api.readKnowledgeTranslation(1, "content", "en");
  await h.api.saveKnowledgeTranslation({ entryId: 1, field: "content", locale: "en", text: "translated answer", expectedSourceHash: before.sourceHash, expectedRevision: 0, actorId: 7, manuallyEdited: true });
  h.entries[0].title = "different question";
  const changed = await h.api.readKnowledgeTranslation(1, "content", "en");
  assert.equal(changed.source, "answer"); assert.equal(changed.state, "STALE");
  await assert.rejects(h.api.saveKnowledgeTranslation({ entryId: 1, field: "content", locale: "en", text: "outdated", expectedSourceHash: before.sourceHash, expectedRevision: 1, actorId: 7, manuallyEdited: true }), /SOURCE_CHANGED/);
  h.entries[0].enabled = 0;
  assert.equal(await h.api.readEnabledKnowledgeForLanguage(1, "content", "en"), null);
});
