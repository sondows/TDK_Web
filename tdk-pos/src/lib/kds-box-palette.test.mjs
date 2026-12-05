import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const table = (tableNo, extra = {}) => ({ sessionKind: "DINE_IN", tableNo, ...extra });
const clientSource = readFileSync(new URL("../app/kitchen/KitchenClient.tsx", import.meta.url), "utf8");
const clientAst = ts.createSourceFile("KitchenClient.tsx", clientSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const nodes = [];
const visit = node => { nodes.push(node); ts.forEachChild(node, visit); };
visit(clientAst);
const finalMap = nodes.find(node => ts.isCallExpression(node) &&
  node.expression.getText(clientAst) === "visibleForRender.map");
const callback = finalMap.arguments[0];
const palette = callback.body.statements.flatMap(statement => ts.isVariableStatement(statement) ? [...statement.declarationList.declarations] : [])
  .find(declaration => declaration.name.getText(clientAst) === "palette");
const colorAt = runInNewContext("(cardIndex) => " + palette.initializer.getText(clientAst), { CARD_PALETTES: ["blue", "purple"] });
const colors = cards => cards.map((_, index) => colorAt(index));

test("the final sorted card list starts blue and alternates independently of table numbers", () => {
  assert.deepEqual(colors([9, 5, 10]), ["blue", "purple", "blue"]);
  assert.deepEqual(colors([2, 4, 6, 8, 10, 12]), ["blue", "purple", "blue", "purple", "blue", "purple"]);
});

test("numeric, named and takeout cards all use their visible position", () => {
  assert.deepEqual(colors(["VIP", null, "takeout", "9"]), ["blue", "purple", "blue", "purple"]);
});

test("removing the front card recolors survivors from blue again", () => {
  const cards = [9, 5, 10];
  assert.deepEqual(cards.slice(1).map((number, index) => [number, colorAt(index)]), [[5, "blue"], [10, "purple"]]);
  assert.deepEqual(colors([cards[0], cards[2]]), ["blue", "purple"]);
});

test("kitchen and store apply the same alternating rule to each own ordering", () => {
  const kitchen = [9, 5, 10], store = [5, 10, 9];
  assert.equal(colors(kitchen)[kitchen.indexOf(5)], "purple");
  assert.equal(colors(store)[store.indexOf(5)], "blue");
});

test("palette is declared once in the final card callback and shared by its rows and cooking menus", () => {
  assert.equal(callback.parameters[1].name.getText(clientAst), "cardIndex");
  assert.equal(palette.initializer.getText(clientAst), "CARD_PALETTES[cardIndex % CARD_PALETTES.length]");
  const scopedDeclarations = nodes.filter(node => ts.isVariableDeclaration(node) &&
    node.pos >= callback.pos && node.end <= callback.end && node.name.getText(clientAst) === "palette");
  assert.equal(scopedDeclarations.length, 1);
  const render = callback.getText(clientAst);
  assert.match(render, /style=\{palette\.card\}/);
  assert.match(render, /style=\{isCooking \? palette\.cooking : undefined\}/);
  assert.doesNotMatch(render, /tablePalette\(|kdsTablePaletteIndex|displayPaletteOrdinal/);
});

test("KDS GET returns table numbers without palette allocation, connection locks or writes", async () => {
  const tasks = [table("9", { taskId: 101 }), table("10", { taskId: 102 })];
  const calls = [];
  const mocks = {
    "@/lib/kds-auth": { getCurrentKdsStaff: async () => ({ staffId: 1 }) },
    "@/lib/kds-server": { syncKdsOrders: async () => calls.push("sync"), listKdsTasks: async window => {
      assert.equal(window, 180000); calls.push("list"); return tasks;
    } },
    "@/lib/kds-arrival-sound-setting": { getKdsArrivalSoundSettings: async () => ({}) },
    "@/lib/kds-arrival-sound": { DEFAULT_KDS_ARRIVAL_SOUND_SETTINGS: {} },
    "@/lib/kds-cooking-settings": { getKdsCookingSettings: async () => ({}) },
    "@/lib/kds-completion-countdown-setting": { getKdsCompletionCountdownSeconds: async () => 3 },
    "@/lib/kds-completed-time-shrink-setting": { getKdsCompletedTimeShrinkStartMinutes: async () => 1 },
    "@/lib/kds-order-bundle-setting": { getKdsOrderBundleSettings: async () => ({ enabled: true, minutes: 3 }) },
    "@/lib/kds-table-order": { activeKdsSessionIds: () => [], getKdsTableOrder: async () => ({}), getKdsPartyTableOrder: async () => ({}) },
    "@/db": { pool: { query: async sql => {
      assert.match(sql, /FROM audit_logs/); assert.doesNotMatch(sql, /system_settings|FOR UPDATE|INSERT|UPDATE |DELETE/i);
      calls.push("spicy"); return [[]];
    }, getConnection: () => { throw Error("Unexpected palette transaction"); } } },
  };
  const source = readFileSync(new URL("../app/api/kitchen/route.ts", import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const loaded = { exports: {} };
  runInNewContext(compiled, { module: loaded, exports: loaded.exports, Response, Date, console, require: name => {
    assert.ok(name in mocks, "unexpected dependency: " + name); return mocks[name];
  } });
  const response = await loaded.exports.GET();
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).tasks, tasks);
  assert.deepEqual(calls, ["sync", "list", "spicy"]);
});
