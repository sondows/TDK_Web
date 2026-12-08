import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as model from "./kds-model.ts";
import * as grouping from "./kds-party-grouping.ts";
import * as qrAddons from "./qr-menu-addon-model.ts";

const nativeRequire = createRequire(import.meta.url);
function load(path, mocks) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  const loadedModule = { exports: {} };
  runInNewContext(compiled, { module: loadedModule, exports: loadedModule.exports, Date, Request, Response, performance,
    console: { error() {} }, require: name => name in mocks ? mocks[name] : nativeRequire(name) });
  return loadedModule.exports;
}

function fixture({ paid = false, closeBeforeLock = false, failTaskId, authenticated = true } = {}) {
  const now = Date.now() - 30_000;
  const makeRow = (taskId, kdsKind, { sessionId = 9, orderId = 1, offset = 0, eligible = true } = {}) => ({
    taskId, itemId: 100 + taskId, orderId, sessionId, tableId: 4, groupId: null,
    kind: kdsKind === "POT" ? "POT" : "SOLO", kdsKind: eligible ? kdsKind : "NONE",
    kdsGroupKey: null, compatibilityKey: kdsKind === "POT" ? "POT" : "SOLO",
    changedAtMs: now + offset, status: "DONE", cookingGroupId: null,
    cookingStartedAtMs: now - 500 + offset, cookingCompletedAtMs: now + offset,
    postCookTimerMinutes: kdsKind === "POT" ? 7 : null, postCookTimerStartedAtMs: now + offset,
    previousState: JSON.stringify({ status: "COOKING", boilTimeMinutes: 7 }),
    sessionKind: "DINE_IN", orderStatus: "ACCEPTED", sessionStatus: "OPEN",
    confirmedAtMs: now - 1000, orderedAtMs: now - 1000, itemStatus: "ACTIVE", remaining: 2, kdsVisible: 1,
    itemName: "Fixture", qty: 2, amount: 2000, option: "spicy",
  });
  const rows = [makeRow(1, "POT"), makeRow(2, "POT"), makeRow(3, "ADDON"),
    makeRow(4, "ADDON", { orderId: 4 }), makeRow(5, "SOLO"), makeRow(6, "POT", { orderId: 6, offset: 10 }),
    makeRow(7, "POT", { sessionId: 8 }), makeRow(8, "SOLO", { eligible: false })];
  for (const row of rows) row.memberItems = JSON.stringify([{ itemId: row.itemId, kind: row.kind }]);
  const original = structuredClone(rows);
  const trace = [];
  let before;
  const connection = {
    async beginTransaction() { before = structuredClone(rows); },
    async query(sql, params = []) {
      if (sql.startsWith("SET TRANSACTION")) return [[]];
      if (sql.includes("FROM dining_tables")) { trace.push("table"); return [[{ tableId: 4 }]]; }
      if (sql.includes("FROM table_sessions WHERE session_id=?") && sql.startsWith("SELECT table_id AS tableId")) {
        const lock = sql.endsWith("FOR UPDATE");
        if (lock) trace.push("visit");
        return [[{ tableId: 4, sessionKind: "DINE_IN", status: closeBeforeLock && lock ? "CLOSED" : "OPEN" }]];
      }
      if (sql.includes("FROM orders o INNER JOIN kds_tasks")) {
        trace.push("tasks");
        return [rows.filter(row => row.sessionId === params[0])];
      }
      if (sql.includes("FROM kds_tasks k INNER JOIN orders")) return [rows];
      if (sql.includes("FROM system_settings") || sql.includes("FROM order_item_options")) return [[]];
      if (sql.includes("FROM order_items oi")) return [rows.filter(row => params[0].includes(row.itemId))];
      if (sql.includes("FROM order_items WHERE order_id=")) {
        trace.push("items");
        return [rows.filter(row => row.orderId === params[0] && params[1].includes(row.itemId))];
      }
      if (sql.includes("FROM checkout_items")) {
        assert.match(sql, /c\.status='PAID'[\s\S]*FOR UPDATE/);
        trace.push("checkout");
        return [paid ? [{ checkout_id: 31 }] : []];
      }
      throw Error("Unexpected SQL: " + sql);
    },
    async execute(sql, [changedAtMs, id, oldVersion]) {
      assert.match(sql, /UPDATE kds_tasks SET status='WAITING'/);
      const row = rows.find(task => task.taskId === id);
      if (id === failTaskId || row.status !== "DONE" || oldVersion !== row.changedAtMs) return [{ affectedRows: 0 }];
      trace.push(id);
      Object.assign(row, { status: "WAITING", changedAtMs, cookingGroupId: null, cookingStartedAtMs: null,
        cookingCompletedAtMs: null, postCookTimerMinutes: null, postCookTimerStartedAtMs: null, previousState: null });
      return [{ affectedRows: 1 }];
    },
    async commit() { trace.push("commit"); },
    async rollback() { rows.splice(0, rows.length, ...before); trace.push("rollback"); },
    release() {},
  };
  const server = load("./kds-server.ts", { "server-only": {}, "@/lib/kds-model": model,
    "@/lib/kds-party-grouping": grouping, "@/lib/qr-menu-addon-model": qrAddons,
    "@/db": { pool: { getConnection: async () => connection } } });
  const route = load("../app/api/kitchen/tasks/[taskId]/route.ts", {
    "@/lib/kds-server": server, "@/lib/kds-model": model,
    "@/lib/kds-auth": { getCurrentKdsStaff: async () => authenticated ? { staffId: 1 } : null },
    "@/lib/kds-cooking-settings": {}, "@/lib/kds-completion-countdown-setting": {},
  });
  const snapshot = ids => ids.map(taskId => ({ taskId, changedAtMs: rows.find(row => row.taskId === taskId).changedAtMs }));
  const request = (taskId, resetTasks, tableSessionId = 9) => route.POST(new Request("http://localhost/", {
    method: "POST", body: JSON.stringify({ action: "RESET_TO_WAITING", resetTasks, tableSessionId }),
  }), { params: Promise.resolve({ taskId: String(taskId) }) });
  return { rows, original, trace, request, snapshot };
}

test("reset saves one entire displayed pot group and its co-completed add-on", async () => {
  const fx = fixture();
  const requested = fx.snapshot([1, 2, 3]);
  const response = await fx.request(1, requested);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.deepEqual(result, { success: true, taskIds: [1, 2, 3], linkedAddonTaskIds: [3],
    status: "WAITING", sessionId: 9, changedAtMs: result.changedAtMs });
  for (const [index, row] of fx.rows.entries()) {
    if (!result.taskIds.includes(row.taskId)) assert.deepEqual(row, fx.original[index]);
    else assert.deepEqual(row, { ...fx.original[index], status: "WAITING", changedAtMs: result.changedAtMs,
      cookingGroupId: null, cookingStartedAtMs: null, cookingCompletedAtMs: null, previousState: null,
      postCookTimerMinutes: null, postCookTimerStartedAtMs: null });
  }
  assert.deepEqual(fx.trace.slice(0, 3), ["table", "visit", "tasks"]);
  assert.deepEqual(fx.trace.slice(-5), ["checkout", 1, 2, 3, "commit"]);
  assert.equal((await fx.request(1, requested)).status, 409);
  Object.assign(fx.rows[0], { status: "COOKING", changedAtMs: result.changedAtMs + 1 });
  assert.equal((await fx.request(1, requested)).status, 409);
  assert.equal(fx.rows[0].status, "COOKING");
});

test("reset accepts a single pot and a standalone dish without touching another row", async () => {
  for (const taskId of [5, 6]) {
    const fx = fixture();
    const response = await fx.request(taskId, fx.snapshot([taskId]));
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).taskIds, [taskId]);
    assert.deepEqual(fx.rows.filter(row => row.taskId !== taskId), fx.original.filter(row => row.taskId !== taskId));
  }
});

test("a displayed add-on with a different completion is preserved", async () => {
  const fx = fixture();
  const marker = { ownerTaskId: 1, requestedAtMs: 1000 };
  fx.rows[0].previousState = JSON.stringify({ completedTaskRequest: marker });
  fx.rows[2].previousState = JSON.stringify({ completedTaskRequest: { ownerTaskId: 3, requestedAtMs: 3010 } });
  const independentlyCompleted = structuredClone(fx.rows[2]);
  const response = await fx.request(1, fx.snapshot([1, 2, 3]));
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).taskIds, [1, 2]);
  assert.deepEqual(fx.rows[2], independentlyCompleted);
});

test("reset rejects unauthenticated, stale, partial, foreign and ineligible requests", async () => {
  const unauthenticated = fixture({ authenticated: false });
  assert.equal((await unauthenticated.request(1, unauthenticated.snapshot([1, 2, 3]))).status, 401);
  assert.deepEqual(unauthenticated.trace, []);
  const fx = fixture();
  assert.equal((await fx.request(1, fx.snapshot([1, 2]))).status, 409);
  assert.equal((await fx.request(1, fx.snapshot([1, 2, 3]), 8)).status, 409);
  assert.equal((await fx.request(1, fx.snapshot([1, 2, 3, 7]))).status, 409);
  assert.equal((await fx.request(8, fx.snapshot([8]))).status, 409);
  const prior = fx.snapshot([1, 2, 3]);
  prior[2].changedAtMs--;
  assert.equal((await fx.request(1, prior)).status, 409);
  assert.deepEqual(fx.rows, fx.original);
});

test("payment and visit changes under lock prevent reset, and failed writes roll back the group", async () => {
  for (const options of [{ paid: true }, { closeBeforeLock: true }, { failTaskId: 2 }]) {
    const fx = fixture(options);
    assert.equal((await fx.request(1, fx.snapshot([1, 2, 3]))).status, 409);
    assert.deepEqual(fx.rows, fx.original);
    assert.equal(fx.trace.at(-1), "rollback");
    assert.equal(fx.trace.includes("commit"), false);
    if (options.failTaskId) assert.ok(fx.trace.includes(1));
  }
});
