import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("./route.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions:{ module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022 } }).outputText;
function route(member, poolQuery = async () => [[]]) {
  const exports = {};
  const mocks = {
    "@/lib/qr-order-auth": { resolveQrOrderRequest:async () => member },
    "@/lib/qr-ordering": { getQrOrderingStatus:async () => ({ availability:{ allowed:false }, authEnabled:true, authUnavailable:false }) },
    "@/db": { pool:{ query:poolQuery } },
  };
  runInNewContext(code, { exports, require:name => mocks[name] ?? {}, Response, URL, TextEncoder, console });
  return exports;
}

test("ordering status refuses an unauthenticated QR request", async () => {
  assert.equal((await route(null).GET(new Request("http://localhost"))).status, 401);
});
test("authenticated status identifies the table from the resolved session", async () => {
  const response = await route({ tableId:17, qrSessionId:42 }).GET(new Request("http://localhost"));
  const data = await response.json();
  assert.equal(response.status, 200); assert.equal(data.tableId, 17); assert.equal(data.qrSessionId, 42); assert.equal(data.visitKey, "new");
});

test("attempt status is scoped to the resolved QR session and reports the shared deadline", async () => {
  let args;
  const handler = route({ tableId:17, qrSessionId:42 }, async (_sql, values) => {
    args = values;
    return [[{ state:"PENDING", requestExpiresAtMs:2000, codeExpiresAtMs:1800, serverNowMs:1000, codeActive:1 }]];
  });
  const response = await handler.GET(new Request(`http://localhost?attemptId=123e4567-e89b-42d3-a456-426614174000`));
  const data = await response.json();
  assert.equal(response.status, 200); assert.equal(data.state, "PENDING");
  assert.equal(data.codeExpiresAtMs, 1800);
  assert.deepEqual(Array.from(args), ["123e4567-e89b-42d3-a456-426614174000", 42, 17]);
});

test("attempt status expires an attempt when its shared issuance is no longer active", async () => {
  const handler = route({ tableId:17, qrSessionId:42 }, async () => [[{
    state:"PENDING", requestExpiresAtMs:3000, codeExpiresAtMs:900, serverNowMs:1000, codeActive:0,
  }]]);
  const response = await handler.GET(new Request("http://localhost?attemptId=123e4567-e89b-42d3-a456-426614174000"));
  const data = await response.json();
  assert.equal(response.status, 200); assert.equal(data.state, "EXPIRED"); assert.equal(data.codeExpiresAtMs, null);
});
