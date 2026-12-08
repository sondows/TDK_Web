import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { createRequire } from "node:module";
import { pool, db } from "../src/db/index.ts";
import * as store from "../src/lib/promotion-store.ts";
import * as catalog from "../src/lib/qr-menu-catalog.ts";
import * as cart from "../src/lib/qr-wait-order-data.ts";
import * as visit from "../src/lib/qr-visit-session.ts";
import * as hostAccess from "../src/lib/host-access.ts";

assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
try {
  const [[database]] = await pool.query("SELECT DATABASE() AS name");
  assert.equal(database.name, "TDK_POS_TEST");
  const source = readFileSync(new URL("../src/app/api/qr/promotion-preview/route.ts", import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  const loaded = { exports: {} };
  runInNewContext(compiled, { module: loaded, exports: loaded.exports, Response, TextEncoder, console,
    require: name => ({
      "@/db": { db }, "@/lib/promotion-store": store, "@/lib/qr-menu-catalog": catalog,
      "@/lib/qr-wait-order-data": cart, "@/lib/qr-visit-session": visit,
      "@/lib/qr-order-auth": { resolveQrOrderRequest: async () => null },
    })[name] });
  const proxySource = readFileSync(new URL("../src/proxy.ts", import.meta.url), "utf8");
  const proxyCompiled = ts.transpileModule(proxySource, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  const proxyModule = { exports: {} };
  const nativeRequire = createRequire(import.meta.url);
  runInNewContext(proxyCompiled, { module: proxyModule, exports: proxyModule.exports, Headers, URL, process,
    require: name => name === "@/lib/host-access" ? hostAccess : nativeRequire(name) });
  const { NextRequest } = nativeRequire("next/server");
  const ingress = proxyModule.exports.proxy(new NextRequest("https://tdkon.myasustor.com/api/qr/promotion-preview", {
    method: "POST", headers: { host: "tdkon.myasustor.com", origin: "https://tdkon.myasustor.com" },
  }));
  assert.equal(ingress.status, 200);
  assert.equal(ingress.headers.get("x-middleware-next"), "1");
  const request = (mode, lines, origin = "https://tdkon.myasustor.com") =>
    new Request("https://tdkon.myasustor.com/api/qr/promotion-preview", {
      method: "POST", headers: { host: "tdkon.myasustor.com", origin, "content-type": "application/json" },
      body: JSON.stringify({ mode, cart: lines }),
    });
  const [menus] = await pool.query("SELECT menu_id AS id,price FROM menus WHERE menu_id IN (18)");
  assert.equal(Number(menus[0]?.price), 1000);
  for (const [qty, discount] of [[1, 0], [2, 0], [3, 1000], [4, 1000], [6, 2000]]) {
    const response = await loaded.exports.POST(request("entrance", [{ menuId: 18, qty, options: [] }]));
    const result = await response.json();
    assert.equal(response.status, 200, JSON.stringify(result));
    assert.equal(result.subtotal, qty * 1000);
    assert.equal(result.discount, discount);
    assert.equal(result.expectedTotal, qty * 1000 - discount);
  }
  const combo = await loaded.exports.POST(request("entrance", [
    { menuId: 1, qty: 2, options: [{ modifierOptionId: 31, qty: 1 }] },
    { menuId: 7, qty: 1, options: [] },
    { menuId: 18, qty: 3, options: [] },
  ]));
  const comboResult = await combo.json();
  assert.equal(combo.status, 200, JSON.stringify(comboResult));
  assert.deepEqual([comboResult.subtotal, comboResult.discount, comboResult.expectedTotal], [27000, 1000, 26000]);
  assert.equal((await loaded.exports.POST(request("table", [{ menuId: 18, qty: 3, options: [] }]))).status, 401);
  assert.equal((await loaded.exports.POST(request("entrance", [{ menuId: 18, qty: -1, options: [] }]))).status, 400);
  assert.equal((await loaded.exports.POST(request("entrance", [], "https://wrong.example"))).status, 403);
  console.log("TDK_POS_TEST read-only QR preview: quantities 1, 2, 3, 4 and 6 plus request guards PASS");
} finally {
  await pool.end();
}
