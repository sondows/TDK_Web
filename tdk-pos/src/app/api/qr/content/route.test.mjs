import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("./route.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function route(member, items = []) {
  const calls = [];
  const exports = {};
  const mocks = {
    "@/lib/qr-order-auth": { resolveQrOrderRequest: async () => member },
    "@/lib/qr-content": { listCustomerQrContent: async (...args) => { calls.push(args); return items; } },
    "@/lib/qr-content-model": { parseQrContentArea: (screen, position) => ["order_history", "order"].includes(screen) && ["top", "bottom"].includes(position) ? { screen, position } : null },
    "@/lib/webtoon-model": { isWebtoonLocale: value => ["ko", "en", "ja", "zh-CN", "zh-TW"].includes(value) },
  };
  runInNewContext(code, { exports, require: name => mocks[name] ?? {}, Response, URL });
  return { handler: exports, calls };
}

test("QR content reads require an existing QR session", async () => {
  const { handler } = route(null);
  assert.equal((await handler.GET(new Request("http://localhost/api/qr/content?screen=order_history&position=top"))).status, 401);
});

test("customer query is limited to one area and supported language", async () => {
  const { handler, calls } = route({ tableId: 5 }, [{ id: "8", type: "text", text: "안내" }]);
  const response = await handler.GET(new Request("http://localhost/api/qr/content?screen=order_history&position=bottom&locale=zh-TW"));
  assert.equal(response.status, 200);
  assert.deepEqual(calls, [["order_history", "bottom", "zh-TW"]]);
  assert.deepEqual(await response.json(), { success: true, area: { screen: "order_history", position: "bottom" }, items: [{ id: "8", type: "text", text: "안내" }] });
});

test("invalid areas are rejected without querying content", async () => {
  const { handler, calls } = route({ tableId: 5 });
  const response = await handler.GET(new Request("http://localhost/api/qr/content?screen=order_history&position=center"));
  assert.equal(response.status, 400);
  assert.equal(calls.length, 0);
});
