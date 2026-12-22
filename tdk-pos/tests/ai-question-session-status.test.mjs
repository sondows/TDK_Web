import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
const source = ts.transpileModule(readFileSync(new URL("../src/lib/ai-question-session-status.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function fixture(member, rows) {
  const calls = [];
  const mocks = { "server-only": {}, "@/db": { pool: { execute: async (sql, args) => { calls.push([sql, args]); return [rows]; } } },
    "@/lib/qr-order-auth": { resolveQrOrderRequest: async () => member }, "@/lib/ai-question-limits": { getQuestionLimits: async () => ({ session: 20 }) } };
  const api = {}; runInNewContext(source, { exports: api, require: name => mocks[name], Number, Math, Error });
  return { api, calls };
}
test("unbound QR session cannot query another table", async () => {
  const f = fixture({ canViewOrders: false, sessionId: null }, []);
  await assert.rejects(f.api.getQuestionSessionStatus({}), /SESSION_UNCONFIRMED/); assert.equal(f.calls.length, 0);
});
test("status uses authenticated table and open visit only", async () => {
  const f = fixture({ canViewOrders: true, sessionId: 45, tableId: 7 }, [{ used: 3 }]);
  const result = await f.api.getQuestionSessionStatus({ sessionId: 999 });
  assert.deepEqual(Array.from(f.calls[0][1]), [45, 7]); assert.match(f.calls[0][0], /s\.status='OPEN'/);
  assert.equal(result.used, 3); assert.equal(result.remaining, 17); assert.equal(result.enforcement, "NOT_ENFORCED");
  const closed = fixture({ canViewOrders: true, sessionId: 45, tableId: 7 }, []);
  await assert.rejects(closed.api.getQuestionSessionStatus({}), /SESSION_UNCONFIRMED/);
});
