import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("./route.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions:{ module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022 } }).outputText;
function route(member) {
  const exports = {};
  const mocks = {
    "@/lib/qr-order-auth": { resolveQrOrderRequest:async () => member },
    "@/lib/qr-ordering": { getQrOrderingStatus:async () => ({ availability:{ allowed:false }, authEnabled:true, authUnavailable:false }) },
    "@/db": { pool:{ query:async () => [[]] } },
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
