import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

// Execute the private helper without importing the server or opening a database.
const source = readFileSync(new URL("./kds-server.ts", import.meta.url), "utf8");
const ast = ts.createSourceFile("kds-server.ts", source, ts.ScriptTarget.Latest, true);
const declaration = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "getActivePrimaryTaskIds");
assert.ok(declaration);
const compiled = ts.transpileModule(declaration.getText(ast), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const selectActive = runInNewContext(compiled + "\ngetActivePrimaryTaskIds;");

const member = (itemId, kind, simpleCook = false) => ({ itemId, kind, simpleCook });
const row = (...members) => ({ memberItems: JSON.stringify(members) });
const item = (itemId, extra = {}) => ({
  itemId, itemStatus: "ORDERED", orderStatus: "ORDERED", sessionStatus: "OPEN",
  kdsKind: "POT", kdsVisible: 1, remaining: 1, ...extra,
});
const mockConnection = items => {
  const calls = [];
  return { calls, connection: { query: async (sql, parameters) => {
    calls.push({ sql, parameters: JSON.parse(JSON.stringify(parameters)) });
    const requested = new Set(parameters[0]);
    return [items.filter(value => requested.has(Number(value.itemId)))];
  } } };
};

test("active primary items retain ADDONs and components policy, visibility and cancellation filters", async () => {
  const rows = [
    row(member(1, "POT")), row(member(2, "ADDON", true)),
    row(member(3, "ADDON", true), member(30, "COMPONENT", true)),
    row(member(4, "SOLO", true)), row(member(5, "SOLO"), member(50, "COMPONENT")),
    row(member(1, "POT")), ...Array.from({ length: 8 }, (_, index) => row(member(6 + index, "POT"))),
  ];
  const { connection, calls } = mockConnection([
    item("3", { kdsKind: "ADDON" }), item(1), item(2, { kdsKind: "ADDON" }), item(5), item(3),
    item(4), item(30), item(50), item(6, { itemStatus: "CANCELLED" }),
    item(7, { orderStatus: "CANCELLED" }), item(8, { sessionStatus: "CLOSED" }),
    item(9, { kdsKind: "NONE" }), item(10, { kdsVisible: 0 }), item(11, { remaining: "0" }),
    item(12, { remaining: -1 }), item(13, { remaining: "invalid" }),
  ]);
  assert.deepEqual([...await selectActive(connection, rows)], [3, 1, 2, 5]);
  assert.equal(calls.length, 1);
  const expectedIds = [1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13];
  assert.deepEqual(calls[0].parameters, [expectedIds, expectedIds]);
});

test("item locking stays enabled by default and true, with identical selection when false", async () => {
  const runs = [];
  for (const lockArguments of [[], [true], [false]]) {
    const { connection, calls } = mockConnection([item(2, { kdsKind: "ADDON" }), item(1)]);
    const result = await selectActive(connection, [row(member(1, "POT"), member(2, "ADDON"))], ...lockArguments);
    assert.deepEqual([...result], [2, 1]);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].parameters, [[1, 2], [1, 2]]);
    runs.push(calls[0].sql);
  }
  assert.equal(runs[0], runs[1]);
  assert.match(runs[0], /FOR UPDATE$/);
  assert.doesNotMatch(runs[2], /FOR UPDATE/);
  assert.equal(runs[0].replace(/FOR UPDATE$/, ""), runs[2]);
});

test("empty, component-only and independent simple SOLO rows do not query or lock items", async () => {
  for (const rows of [[], [row()], [row(member(1, "COMPONENT"))],
    [row(member(2, "SOLO", true), member(3, "COMPONENT"))]]) {
    const { connection, calls } = mockConnection([]);
    assert.deepEqual([...await selectActive(connection, rows)], []);
    assert.equal(calls.length, 0);
  }
});
