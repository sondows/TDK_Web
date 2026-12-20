import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("./route.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions:{ module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022 } }).outputText;
function route(member, visits = []) {
  const exports = {};
  const calls = [];
  const mocks = {
    "@/lib/qr-visit-session": { isSameOriginQrRequest:() => true },
    "@/lib/qr-order-auth": { resolveQrOrderRequest:async (_request, touch) => { calls.push(touch); return member; } },
    "@/lib/qr-menu-catalog": { loadQrMenuCatalog:async () => ({}) },
    "@/lib/qr-wait-order-data": { enrichQrCatalog:() => ({}), validateQrWaitCart:() => [{ line:{ menuId:1, qty:1 }, unitPrice:1000 }], qrWaitCartTotal:() => 1000 },
    "@/lib/promotion-store": { findOpenPromotionSession:async () => null, publicPromotionRules:async () => [], previewOrderPromotions:async () => [] },
    "@/lib/qr-promotion-names": { loadQrPromotionNames:async () => new Map(), withQrPromotionNames:item => item },
    "@/db/schema": { tableSessions:{ sessionId:"id", tableId:"table", status:"status", sessionKind:"kind" } },
    "drizzle-orm": { and:(...args) => args, eq:(...args) => args },
    "@/db": { db:{ transaction:async fn => fn({ select:() => ({ from:() => ({ where:() => ({ limit:async () => visits }) }) }) }) } },
  };
  runInNewContext(code, { exports, require:name => mocks[name] ?? {}, Response, URL, TextEncoder, console, Number, String, Math });
  return { api:exports, calls };
}
const request = (mode, context) => new Request("http://localhost/api/qr/promotion-preview", { method:"POST", headers:{ "Content-Type":"application/json" }, body:JSON.stringify({ mode, cart:[{ menuId:1, qty:1, options:[] }], ...(context ? { context } : {}) }) });

test("table preview requires a QR session and does not touch its activity timestamp", async () => {
  const invalid = route(null);
  assert.equal((await invalid.api.POST(request("table"))).status, 401);
  assert.deepEqual(invalid.calls, [false]);
  const valid = route({ tableId:7, sessionId:null, canViewOrders:false });
  const response = await valid.api.POST(request("table"));
  assert.equal(response.status, 200); assert.equal((await response.json()).expectedTotal, 1000); assert.deepEqual(valid.calls, [false]);
});
test("entrance preview remains available without a table session", async () => {
  const h = route(null);
  assert.equal((await h.api.POST(request("entrance"))).status, 200);
  assert.deepEqual(h.calls, []);
});
test("new clients reject changed table, QR session or visit while legacy requests remain compatible", async () => {
  const member = { tableId:7, qrSessionId:9, sessionId:null, canViewOrders:false };
  const context = { tableId:7, qrSessionId:9, visitKey:"new" };
  assert.equal((await route(member).api.POST(request("table", context))).status, 200);
  assert.equal((await route(member).api.POST(request("table", { ...context, tableId:8 }))).status, 409);
  assert.equal((await route(member).api.POST(request("table", { ...context, qrSessionId:10 }))).status, 409);
  assert.equal((await route(member, [{ id:12 }]).api.POST(request("table", context))).status, 409);
  assert.equal((await route(member).api.POST(request("table"))).status, 200);
});
