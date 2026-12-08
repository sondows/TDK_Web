import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as model from "./kds-model.ts";
import * as grouping from "./kds-party-grouping.ts";
import * as qrAddons from "./qr-menu-addon-model.ts";

const nativeRequire = createRequire(import.meta.url);

function loadServer(pool) {
  const source = readFileSync(resolve(import.meta.dirname, "kds-server.ts"), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  const loadedModule = { exports: {} };
  runInNewContext(compiled, {
    module: loadedModule, exports: loadedModule.exports, Date, console,
    require: name => name === "server-only" ? {} : name === "@/db" ? { pool }
      : name === "@/lib/kds-model" ? model : name === "@/lib/kds-party-grouping" ? grouping
        : name === "@/lib/qr-menu-addon-model" ? qrAddons : nativeRequire(name),
  }, { filename: "kds-server.ts" });
  return loadedModule.exports;
}

function completionDb(startSource) {
  const changedAtMs = Date.now() - 500;
  const storedTask = {
    taskId: 45, status: "COOKING", cookingGroupId: null, cookingStartedAtMs: changedAtMs,
    cookingCompletedAtMs: null, changedAtMs,
    previousState: JSON.stringify({ status: "WAITING", cookingGroupId: null,
      cookingStartedAtMs: null, cookingCompletedAtMs: null, startSource }),
    memberItems: JSON.stringify([{ itemId: 73, kind: "SOLO" }]), kind: "SOLO",
  };
  let committed = false;
  const connection = {
    async beginTransaction() {}, async commit() { committed = true; }, async rollback() {}, release() {},
    async query(sql) {
      if (sql.includes("FROM kds_tasks WHERE task_id=? FOR UPDATE")) return [[storedTask]];
      if (sql.includes("FROM system_settings")) return [[]];
      if (sql.includes("FROM order_items oi")) return [[{
        itemId: 73, parentItemId: null, timerEligible: 0, kdsKind: "SOLO", kdsVisible: 1,
        itemStatus: "ACTIVE", remaining: 1, orderStatus: "CONFIRMED", sessionStatus: "OPEN",
      }]];
      throw new Error(`Unexpected KDS completion query: ${sql.slice(0, 80)}`);
    },
    async execute() { return [{ affectedRows: 1 }]; },
  };
  return { changedAtMs, get committed() { return committed; }, pool: { async getConnection() { return connection; } } };
}

test("server accepts the status-button completion after a menu-button start, including before start request UI settles", async () => {
  const db = completionDb("MENU");
  const server = loadServer(db.pool);
  const result = await server.requestKdsTaskCompletion(45,
    { status: "COOKING", changedAtMs: db.changedAtMs }, undefined, 5, "STATUS");
  assert.equal(db.committed, true);
  assert.equal(typeof result.requestedAtMs, "number");
  assert.equal(result.completionCountdownSeconds, 5);
});

test("server rejects same-button undo attempts, center-menu completion, and table starts during the undo window", async () => {
  for (const [startSource, completionInputButton] of [["MENU", "MENU"], ["STATUS", "MENU"], ["TABLE", "STATUS"], ["STATUS", "STATUS"], ["STATUS", undefined]]) {
    const db = completionDb(startSource);
    const server = loadServer(db.pool);
    await assert.rejects(
      server.requestKdsTaskCompletion(45, { status: "COOKING", changedAtMs: db.changedAtMs }, undefined, 5, completionInputButton),
      error => error.statusCode === 409 && error.message.includes("완료 요청을 시작할 수 없습니다"),
    );
    assert.equal(db.committed, false);
  }
});

test("server status start and undo restore the linked add-on and cooking timestamps in the same transaction", async () => {
  const makeTask = (taskId, kind) => ({ taskId, kind, memberItems: JSON.stringify([{ itemId: taskId, kind }]),
    status: "WAITING", previousState: null, cookingGroupId: null, cookingStartedAtMs: null,
    cookingCompletedAtMs: null, changedAtMs: null, sessionId: 12, tableId: 2, sessionKind: "DINE_IN",
    sessionStatus: "OPEN", orderStatus: "CONFIRMED", orderId: 6, confirmedAtMs: 1000, orderedAtMs: 1000 });
  const pot = makeTask(45, "POT"), addon = makeTask(46, "SOLO");
  const rows = [pot, addon];
  const items = rows.map(task => ({ itemId: task.taskId, itemStatus: "ACTIVE", status: "ACTIVE",
    kdsKind: task.kind === "POT" ? "POT" : "ADDON", kdsVisible: 1, remaining: 1,
    sessionStatus: "OPEN", orderStatus: "CONFIRMED" }));
  let commits = 0;
  const db = {
    async beginTransaction() {}, async commit() { commits++; }, async rollback() {}, release() {},
    async query(sql, params) {
      if (sql.includes("FROM kds_tasks WHERE task_id=? FOR UPDATE")) return [[rows.find(row => row.taskId === params[0])]];
      if (sql.includes("FROM system_settings")) return [[]];
      if (sql.includes("WHERE s.table_id=")) return [rows];
      if (sql.includes("FROM order_items oi")) return [items];
      throw new Error(`Unexpected KDS status query: ${sql.slice(0, 80)}`);
    },
    async execute(sql, params) {
      assert.match(sql, /cooking_started_at_ms=\?/);
      const [status, cookingGroupId, cookingStartedAtMs, cookingCompletedAtMs, previousState, changedAtMs,
        postCookTimerMinutes, postCookTimerStartedAtMs, taskId] = params;
      Object.assign(rows.find(row => row.taskId === taskId), { status, cookingGroupId, cookingStartedAtMs,
        cookingCompletedAtMs, previousState, changedAtMs, postCookTimerMinutes, postCookTimerStartedAtMs });
      return [{ affectedRows: 1 }];
    },
  };
  const server = loadServer({ getConnection: async () => db });
  const started = await server.updateKdsTask(45, "STATUS", { status: "WAITING", changedAtMs: null });
  assert.ok(rows.every(task => task.status === "COOKING" && task.cookingStartedAtMs === started.startedAtMs));
  const cooking = { status: "COOKING", changedAtMs: started.changedAtMs };
  const { previousState } = pot;
  pot.previousState = JSON.stringify({ ...JSON.parse(previousState), boilTimeMinutes: 10 });
  await assert.rejects(server.updateKdsTask(45, "STATUS", cooking), error => error.statusCode === 409);
  assert.ok(rows.every(task => task.status === "COOKING"));
  assert.equal(commits, 1);
  pot.previousState = previousState;
  const undone = await server.updateKdsTask(45, "STATUS", cooking);
  assert.equal(undone.status, "WAITING");
  assert.ok(rows.every(task => task.status === "WAITING" && task.cookingStartedAtMs === null &&
    task.cookingCompletedAtMs === null && task.postCookTimerStartedAtMs === null));
  assert.equal(commits, 2);
});
