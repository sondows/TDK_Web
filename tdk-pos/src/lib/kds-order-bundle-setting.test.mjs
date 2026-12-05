import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as model from "./kds-model.ts";

const enabledKey = "kds_order_bundle_enabled", minutesKey = "kds_order_bundle_minutes";
const values = (enabled, minutes) => new Map([[enabledKey, enabled], [minutesKey, minutes]]);
const plain = value => JSON.parse(JSON.stringify(value));
const compile = source => ts.transpileModule(source, { compilerOptions: {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
} }).outputText;
const settingSource = readFileSync(new URL("./kds-order-bundle-setting.ts", import.meta.url), "utf8");
const serverSource = readFileSync(new URL("./kds-server.ts", import.meta.url), "utf8");

// This test-only loader also supports comparison against the pre-edit source snapshots.
export function loadBundleReaders(provider, sources = {}) {
  const generalCalls = [], transactionCalls = [];
  const schema = { settingKey: "settingKey", settingValue: "settingValue" };
  const db = { select: selection => {
    generalCalls.push(["select", plain(selection)]);
    return { from: table => {
      assert.equal(table, schema);
      generalCalls.push(["from"]);
      return { where: async predicate => {
        generalCalls.push(["where", plain(predicate)]);
        return provider();
      } };
    } };
  } };
  const loaded = { exports: {} };
  runInNewContext(compile(sources.setting ?? settingSource), { module: loaded, exports: loaded.exports,
    require: name => {
      if (name === "server-only") return {};
      if (name === "@/lib/kds-model") return model;
      if (name === "@/db") return { db };
      if (name === "@/db/schema") return { systemSettings: schema };
      if (name === "drizzle-orm") return { inArray: (column, keys) => [column, keys] };
      throw Error("Unexpected dependency: " + name);
    } });
  const source = sources.server ?? serverSource;
  const ast = ts.createSourceFile("kds-server.ts", source, ts.ScriptTarget.Latest, true);
  const declaration = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "readKdsOrderBundleWindowMs");
  assert.ok(declaration);
  const readWindow = runInNewContext(compile(declaration.getText(ast)) + "\nreadKdsOrderBundleWindowMs;", { ...model });
  const connection = { query: async (...args) => {
    transactionCalls.push(plain(args));
    return [(await provider()).map(row => ({ settingKey: row.key, settingValue: row.value }))];
  } };
  return { getSettings: loaded.exports.getKdsOrderBundleSettings, readWindow: () => readWindow(connection),
    generalCalls, transactionCalls };
}

test("bundle enabled accepts only the exact string 1 and missing records retain the default", () => {
  assert.deepEqual(model.parseKdsOrderBundleSettings(new Map()), { enabled: false, minutes: 3 });
  for (const raw of [null, undefined, "", "0", 0, 1, true, false, "true", "false", "TRUE", "False", " 1", "1 ", "01", "invalid"]) {
    assert.deepEqual(model.parseKdsOrderBundleSettings(values(raw, "3")), { enabled: false, minutes: 3 });
  }
  assert.deepEqual(model.parseKdsOrderBundleSettings(values("1", "3")), { enabled: true, minutes: 3 });
});

test("bundle minutes preserve nullish defaults, Number coercion and the existing integer range", () => {
  for (const [raw, expected] of [[null, 3], [undefined, 3], ["1", 1], [1, 1], ["60", 60], [60, 60],
    [" 3 ", 3], ["03", 3], ["1e1", 10], ["0x10", 16], [true, 1], [1n, 1], [[3], 3]]) {
    assert.deepEqual(model.parseKdsOrderBundleSettings(values("1", raw)), { enabled: true, minutes: expected });
  }
  for (const raw of ["", " ", "0", 0, -1, "61", 61, 1.5, "1.5", "true", "false", NaN, Infinity, -Infinity, {}, []]) {
    assert.equal(model.parseKdsOrderBundleSettings(values("1", raw)), model.DEFAULT_KDS_ORDER_BUNDLE_SETTINGS);
  }
  assert.deepEqual(model.parseKdsOrderBundleSettings(values("0", "60")), { enabled: false, minutes: 60 });
});

test("bundle parsing preserves minute-conversion errors and reads minutes before enabled", () => {
  for (const enabled of ["0", "1"]) assert.throws(() => model.parseKdsOrderBundleSettings(values(enabled, Symbol("minutes"))), TypeError);
  const error = new Error("coercion failed"), calls = [];
  const raw = { valueOf() { calls.push("convert"); return 3; } };
  const input = { get(key) { calls.push(key); return key === minutesKey ? raw : "1"; } };
  assert.deepEqual(model.parseKdsOrderBundleSettings(input), { enabled: true, minutes: 3 });
  assert.deepEqual(calls, [minutesKey, "convert", enabledKey]);
  assert.throws(() => model.parseKdsOrderBundleSettings(values("0", { valueOf() { throw error; } })), value => value === error);
});

test("normal and transaction readers keep their own query and see each new settings snapshot", async () => {
  let rows = [];
  const readers = loadBundleReaders(() => rows);
  for (const [enabled, minutes, expected, window] of [
    [undefined, undefined, { enabled: false, minutes: 3 }, 0],
    ["1", "1", { enabled: true, minutes: 1 }, 60000],
    ["0", "60", { enabled: false, minutes: 60 }, 0],
    ["1", "60", { enabled: true, minutes: 60 }, 3600000],
    ["1", "invalid", { enabled: false, minutes: 3 }, 0],
  ]) {
    rows = enabled === undefined ? [] : [{ key: enabledKey, value: enabled }, { key: minutesKey, value: minutes }];
    assert.deepEqual(plain(await readers.getSettings()), expected);
    assert.equal(await readers.readWindow(), window);
  }
  assert.equal(readers.generalCalls.length, 15);
  assert.equal(readers.transactionCalls.length, 5);
  assert.deepEqual(readers.generalCalls.slice(0, 3), [
    ["select", { key: "settingKey", value: "settingValue" }], ["from"], ["where", ["settingKey", [enabledKey, minutesKey]]],
  ]);
  const sql = "SELECT setting_key AS settingKey,setting_value AS settingValue FROM system_settings WHERE setting_key IN ('kds_order_bundle_enabled','kds_order_bundle_minutes')";
  for (const call of readers.transactionCalls) assert.deepEqual(call, [sql]);
});

test("query failures propagate without an extra query, connection or transaction operation", async () => {
  const error = new Error("settings query failed");
  const readers = loadBundleReaders(() => { throw error; });
  await assert.rejects(readers.getSettings(), value => value === error);
  assert.equal(readers.transactionCalls.length, 0);
  await assert.rejects(readers.readWindow(), value => value === error);
  assert.equal(readers.transactionCalls.length, 1);
  assert.equal(readers.generalCalls.length, 3);
});
