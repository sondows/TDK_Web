import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
const source = ts.transpileModule(readFileSync(new URL("../src/lib/ai-customer-access.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function fixture(member, token, rows) {
  let queries = 0;
  const builder = { from: () => builder, where: () => builder, limit: async () => { queries++; return rows; } };
  const mocks = { "server-only": {}, "node:crypto": { createHash }, "drizzle-orm": { and: (...x) => x, eq: (...x) => x, gt: (...x) => x, isNull: (...x) => x, sql: () => ({}) },
    "@/db": { db: { select: () => builder } }, "@/db/schema": { qrVisitSessions: { visitorId: "id", tokenHash: "hash", revokedAt: "revoked", expiresAt: "expires" } },
    "@/lib/qr-order-auth": { resolveQrOrderRequest: async () => member }, "@/lib/qr-visit-session": { QR_VISIT_COOKIE: "visit", readRequestCookie: () => token } };
  const api = {}; runInNewContext(source, { exports: api, require: name => mocks[name], Number });
  return { api, queries: () => queries };
}
test("pre-order table identity comes from QR authentication, not client session fields", async () => {
  const f = fixture({ qrSessionId: 17, tableId: 8, sessionId: null }, null, []);
  const result = await f.api.resolveAiCustomerAccess({ sessionId: 999 });
  assert.equal(result.type, "TABLE"); assert.equal(result.subjectId, 17); assert.equal(f.queries(), 0);
});
test("external requires a well-formed, active server visitor", async () => {
  const invalid = fixture(null, "bad", [{ id: 4 }]); assert.equal(await invalid.api.resolveAiCustomerAccess({}), null); assert.equal(invalid.queries(), 0);
  const expired = fixture(null, "a".repeat(43), []); assert.equal(await expired.api.resolveAiCustomerAccess({}), null);
  const valid = fixture(null, "a".repeat(43), [{ id: 4 }]); const result = await valid.api.resolveAiCustomerAccess({});
  assert.equal(result.type, "EXTERNAL"); assert.equal(result.subjectId, 4);
});
