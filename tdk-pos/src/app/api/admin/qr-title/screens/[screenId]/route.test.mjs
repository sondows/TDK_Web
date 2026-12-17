import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("./route.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function route() {
  const writes = [];
  const tx = { insert: () => ({ values: value => ({ onDuplicateKeyUpdate: value2 => { writes.push({ value, value2 }); return Promise.resolve(); } }) }) };
  const mocks = {
    "@/db": { db: { transaction: callback => callback(tx) } },
    "@/db/schema": { systemSettings: {} },
    "@/lib/admin-auth": { requireAdminAccess: async () => null, getCurrentAdminStaff: async () => ({ staffId: 7, role: "manager" }) },
    "@/lib/permissions": { canManageMenu: () => true },
    "@/lib/qr-title-model": {
      isQrTitleScreenId: value => value === "order_history" || value === "order",
      normalizeQrTitleScreenSettings: value => value?.title ? { title: value.title } : null,
      qrTitleScreenSettingKey: (screen, field) => `${screen}_${field}`,
    },
    "@/lib/qr-title-settings": { getQrHistoryAiDisplay: async () => false, getQrOrderAiDisplay: async () => true, getQrTitleScreenSettings: async () => ({ title: "old" }), QR_HISTORY_AI_DISPLAY_KEY: "qr_order_history_ai_display", QR_ORDER_AI_DISPLAY_KEY: "qr_order_menu_ai_display" },
  };
  const exports = {};
  runInNewContext(code, { exports, require: name => mocks[name] ?? {}, Response });
  return { handler: exports, writes };
}

const context = screenId => ({ params: Promise.resolve({ screenId }) });

test("history AI setting can be saved alone without rewriting title settings", async () => {
  const { handler, writes } = route();
  const response = await handler.PUT(new Request("http://localhost", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ aiDisplay: true }) }), context("order_history"));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { success: true, aiDisplay: true });
  assert.equal(writes.length, 1);
  assert.equal(writes[0].value.settingKey, "qr_order_history_ai_display");
  assert.equal(writes[0].value.settingValue, "1");
});

test("title saves do not write or reset the separate AI display setting", async () => {
  const { handler, writes } = route();
  const response = await handler.PUT(new Request("http://localhost", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ settings: { title: "QR title" } }) }), context("order_history"));
  assert.equal(response.status, 200);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].value.settingKey, "order_history_title");
});

test("order AI preference is saved independently from the home preference", async () => {
  const { handler, writes } = route();
  const response = await handler.PUT(new Request("http://localhost", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ aiDisplay: true }) }), context("order"));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { success: true, aiDisplay: true });
  assert.equal(writes.length, 1);
  assert.equal(writes[0].value.settingKey, "qr_order_menu_ai_display");
  assert.equal(writes[0].value.settingValue, "1");
});

test("order screen GET returns its independent assistant preference", async () => {
  const { handler } = route();
  const response = await handler.GET(new Request("http://localhost"), context("order"));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { success: true, settings: { title: "old" }, aiDisplay: true });
});
