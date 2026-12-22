import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as model from "../src/lib/ai-assistant-policy-model.ts";
const source = ts.transpileModule(readFileSync(new URL("../src/lib/ai-assistant-policy.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function fixture({ failAudit = false } = {}) {
  const calls = [], p = model.DEFAULT_ASSISTANT_POLICY;
  const row = { revision: 0, table_limit: 20, table_unlimited: 1, external_limit: 10, external_unlimited: 1, staff_unlimited: 1, staff_daily_limit: 50, staff_general_questions: 0, customer_role: p.customerRole, staff_role: p.staffRole };
  const connection = { beginTransaction: async () => calls.push("begin"), commit: async () => calls.push("commit"), rollback: async () => calls.push("rollback"), release: () => calls.push("release"),
    query: async () => [[row]], execute: async sql => { calls.push(sql.startsWith("INSERT INTO audit_logs") ? "audit" : sql.startsWith("UPDATE ") ? "update" : "insert"); if (sql.startsWith("INSERT INTO audit_logs") && failAudit) throw new Error("audit"); } };
  const mocks = { "server-only": {}, "@/db": { pool: { getConnection: async () => connection, query: async () => [[]] } }, "@/lib/ai-assistant-policy-model": model };
  const api = {}; runInNewContext(source, { exports: api, require: name => mocks[name], Number, JSON, Error });
  return { api, calls };
}
test("settings default without writing and save with audit in one transaction", async () => {
  const f = fixture(); assert.equal((await f.api.getAssistantPolicy()).tableLimit, 20);
  await f.api.saveAssistantPolicy({ ...model.DEFAULT_ASSISTANT_POLICY, tableLimit: 21 }, 7);
  assert.deepEqual(f.calls, ["begin", "insert", "update", "audit", "commit", "release"]);
});
test("revision conflict and audit error roll back", async () => {
  const f = fixture(); await assert.rejects(f.api.saveAssistantPolicy({ ...model.DEFAULT_ASSISTANT_POLICY, revision: 2 }, 7), /AI_POLICY_CONFLICT/); assert.ok(f.calls.includes("rollback"));
  const g = fixture({ failAudit: true }); await assert.rejects(g.api.saveAssistantPolicy({ ...model.DEFAULT_ASSISTANT_POLICY, tableLimit: 2 }, 7), /audit/); assert.ok(g.calls.includes("rollback")); assert.ok(!g.calls.includes("commit"));
});
