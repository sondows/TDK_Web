import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("../src/app/api/admin/menu-descriptions/[menuId]/route.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function setup({ denied, conflict = false } = {}) {
  const calls = [], writes = [];
  class MenuLocalizationConflict extends Error {}
  const tx = { select: () => ({ from: () => ({ where: () => ({ limit: () => ({ for: async () => [{ menuId: 7 }] }) }) }) }), insert: () => ({ values: values => ({ onDuplicateKeyUpdate: async update => { writes.push({values,update}); calls.push("description"); } }) }) };
  const mocks = {
    "drizzle-orm": { eq: () => true, sql: () => "PRESERVE_EXISTING" }, "@/db": { db: { transaction: async fn => fn(tx) } },
    "@/db/schema": { menus: {}, qrMenuDescriptions: {} },
    "@/lib/qr-menu-description-model": { QR_MENU_DESCRIPTION_LOCALE: "ko", parseQrMenuDescriptionInput: body => body },
    "@/lib/qr-menu-description-admin-auth": { requireQrMenuDescriptionManager: async () => denied ? { error: Response.json({}, { status: denied }) } : { staff: { staffId: 12 } } },
    "@/lib/menu-localization-model": { parseForeignKoreanPatch: value => value },
    "@/lib/menu-localization": { MenuLocalizationConflict, saveMenuLocalizationSourceInTransaction: async (...args) => { calls.push(args); if (conflict) throw new MenuLocalizationConflict(); return args[3] + 1; } },
  };
  const exports = {};
  runInNewContext(code, { exports, require: name => mocks[name], Response, Number, Error, Date });
  return { api: exports, calls, writes };
}
const req = body => new Request("https://example.test", { method: "PUT", body: JSON.stringify(body), headers: { "content-type": "application/json" } });
const params = { params: Promise.resolve({ menuId: "7" }) };
test("description write preserves existing authentication boundary", async () => {
  for (const status of [401, 403]) { const h = setup({ denied: status }); assert.equal((await h.api.PUT(req({}), params)).status, status); assert.equal(h.calls.length, 0); }
});
test("omitted source preserves it, changed source uses session staff and revision", async () => {
  const h = setup(); assert.equal((await h.api.PUT(req({ detailDescription: "existing" }), params)).status, 200); assert.deepEqual(h.calls, ["description"]);
  h.calls.length = 0;
  const res = await h.api.PUT(req({ detailDescription: "existing", foreignKoreanDescription: "text\nline", localizationRevision: 2 }), params);
  assert.equal(res.status, 200); assert.equal(h.calls[0][1], 7); assert.equal(h.calls[0][2], "text\nline"); assert.equal(h.calls[0][3], 2); assert.equal(h.calls[0][4], 12); assert.equal((await res.json()).record.localizationRevision, 3);
});
test("stale revision stops description write and responds 409", async () => {
  const h = setup({ conflict: true }); assert.equal((await h.api.PUT(req({ foreignKoreanDescription: "", localizationRevision: 0 }), params)).status, 409); assert.equal(h.calls.length, 1);
});
test("invalid revision is rejected before the transaction", async () => {
  const h = setup(); assert.equal((await h.api.PUT(req({ foreignKoreanDescription: "text", localizationRevision: -1 }), params)).status, 400); assert.equal(h.calls.length, 0);
});
test("unchanged structured origin is not copied into the free-text column", async () => {
  const h=setup();const response=await h.api.PUT(req({shortDescription:"short",detailDescription:"detail",originDescription:"structured fallback",preserveOrigin:true}),params);
  assert.equal(response.status,200);assert.equal(h.writes[0].values.originDescription,null);assert.equal(h.writes[0].update.set.originDescription,"PRESERVE_EXISTING");
});

test("individual Korean field saves preserve unrelated stored fields", async () => {
  const h=setup();const response=await h.api.PUT(req({shortDescription:"edited",detailDescription:"old",originDescription:"old",preserveShort:false,preserveDetail:true,preserveOrigin:true}),params);
  assert.equal(response.status,200);assert.equal(h.writes[0].update.set.shortDescription,"edited");assert.equal(h.writes[0].update.set.detailDescription,"PRESERVE_EXISTING");assert.equal(h.writes[0].update.set.originDescription,"PRESERVE_EXISTING");
});
