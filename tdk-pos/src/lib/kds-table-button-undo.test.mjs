import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as model from "./kds-model.ts";
import { KDS_TABLE_UNDO_MS, KdsTableUndoCoordinator } from "./kds-table-undo-coordinator.ts";

const source = readFileSync(new URL("../app/kitchen/KitchenClient.tsx", import.meta.url), "utf8");
const ast = ts.createSourceFile("KitchenClient.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const declarations = new Map();
let onClick;
let retainedOnClick;
function visit(node) {
  if ((ts.isVariableDeclaration(node) || ts.isFunctionDeclaration(node)) && node.name && ts.isIdentifier(node.name)) {
    declarations.set(node.name.text, node);
  }
  if (ts.isJsxSelfClosingElement(node) && node.tagName.getText(ast) === "KdsTableNumberButton" &&
      node.attributes.properties.some(attribute => attribute.name?.getText(ast) === "task" && attribute.initializer?.getText(ast) === "{firstTask}")) {
    onClick = node.attributes.properties.find(attribute => attribute.name?.getText(ast) === "onClick").initializer.expression;
  }
  if (ts.isJsxSelfClosingElement(node) && node.tagName.getText(ast) === "KdsTableNumberButton" &&
      node.attributes.properties.some(attribute => attribute.name?.getText(ast) === "task" && attribute.initializer?.getText(ast) === "{task}")) {
    retainedOnClick = node.attributes.properties.find(attribute => attribute.name?.getText(ast) === "onClick").initializer.expression;
  }
  ts.forEachChild(node, visit);
}
visit(ast);
const compile = script => ts.transpileModule(script, { compilerOptions: {
  target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React,
} }).outputText;
const ref = current => ({ current });

const task = (taskId, status, kind = "SOLO", memberKind = kind) => ({
  taskId, status, kind, sessionId: 9, sessionKind: "DINE_IN", tableId: 11, changedAtMs: 10 + taskId,
  completionRequestedAtMs: null, items: [{ kind: memberKind }], label: "11",
});

function harness(section = "preparing", { deferStart = false, failStart = false, failCancel = false } = {}) {
  let clock = 0;
  let releaseStart;
  const started = new Promise(resolve => { releaseStart = resolve; });
  const rows = [[{ ...task(1, "COOKING", "POT"), displayAddonTaskIds: [8] }, task(2, "COOKING", "POT")],
    [task(3, "WAITING", "SOLO", "ADDON")], [task(4, "COOKING")], [task(5, "WAITING")], [task(6, "DONE")]];
  const tasks = [...rows.flat(), task(8, "COOKING", "SOLO", "ADDON")];
  const requests = [], errors = [], timers = new Map();
  let nextTimer = 0;
  let nextRefresh = 0;
  const env = {
    ...model, Error, KDS_TABLE_UNDO_MS, section, tasks, tableUndo: new KdsTableUndoCoordinator(),
    groupKdsPotDisplayRows: values => values === tasks ? rows : values.map(value => [value]),
    Date: { now: () => 10000 + clock }, performance: { now: () => clock },
    window: {
      setTimeout: (callback, delay) => { const id = ++nextTimer; timers.set(id, { callback, at: clock + delay }); return id; },
      clearTimeout: id => timers.delete(id),
    },
    router: { refresh() {} }, pendingId: null, pendingTableSessionIds: new Set(), clockOffset: 0,
    completionCountdownSeconds: 3, cookingSettings: { defaultBoilTimeMinutes: 5 },
    refreshRequestId: ref(0), activeMutations: ref(0), tasksRef: ref(tasks),
    setError: message => { if (message) errors.push(message); },
    setTableUndoError: message => { if (message) errors.push(message); },
    setRefreshKey: update => { nextRefresh = update(nextRefresh); },
    submitAddonCompletion: latest => { requests.push({ url: "addon-timer", action: "ADDON_COMPLETE", taskId: latest.taskId }); },
    toggleSimpleCookCompletion: latest => { requests.push({ url: "simple-timer", action: "SIMPLE_COMPLETE", taskId: latest.taskId }); },
    act: () => {}, handleIndividualTaskButton: () => {},
    markClickPaint: () => () => {}, refresh: async () => true,
    readJsonResponse: async response => response.body,
    fetch: async (url, init) => {
      const body = JSON.parse(init.body);
      requests.push({ url, ...body });
      let result = { success: true };
      if (body.action === "START_VISIBLE") {
        if (deferStart) await started;
        result = failStart ? { success: false, message: "start rejected" } :
          { success: true, batchStartId: "start-9", taskIds: [5, 50], taskCount: 2 };
      }
      if (body.action === "REQUEST") result = { success: true, requestId: "complete-9", requestedAtMs: 10001 };
      if (body.action === "REQUEST_COMPLETION") result = { success: true, requestedAtMs: 10002 };
      if (body.action === "CANCEL" || body.action === "CANCEL_COMPLETION") result.cancelled = !failCancel;
      return { ok: result.success, status: 200, url, body: result };
    },
  };
  for (const name of ["tableActionInFlight", "batchStarting", "statusActionInFlight", "taskCompletionFinalizeInFlight"]) env[name] = ref(new Set());
  for (const name of ["tableCompletionRequestOperations", "taskStartOperations", "completionRequestOperations",
    "retainedTableTimers", "addonCountdownTimers", "taskCompletionTimers", "tableCompletionTimers", "tableCompletionCancelIntents"]) env[name] = ref(new Map());
  for (const name of ["projectTasks", "clearProjection", "clearLocalTableCompletion", "clearBoilTimeChoice", "setRetainedTableButtons",
    "setBatchStartingIds", "setPendingCompletionTaskIds", "setPendingTableCompletionRequestIds", "setAddonCountdowns",
    "setNow", "setPendingId", "setTasks", "setClockOffset", "setSelectedBoilTime", "setChoiceTaskId"]) env[name] = () => {};
  for (const name of ["kdsPhysicalTableKey", "hasSeparatePotControls", "canCountDownAddon", "canCountDownSimpleCook", "matchesAddonCountdown",
    "cancelAddonCountdown", "postTableUndo", "changeStatus", "beginAddonCountdown", "handleStatusButton", "advanceCookingTableTasks",
    "startVisibleTableTasks", "dispatchTableButtonClick"]) {
    const initializer = declarations.get(name).initializer;
    const expression = ts.isCallExpression(initializer) ? initializer.arguments[0] : initializer;
    env[name] = runInNewContext(compile(`(${expression.getText(ast)})`), env);
  }
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const press = (visible = tasks) => {
    const firstTask = visible[0];
    env.firstTask = firstTask;
    env.physicalTableSessions = [{ sessionId: firstTask.sessionId, tasks: visible }];
    return runInNewContext(compile(`(${onClick.getText(ast)})`), env)();
  };
  const pressRetained = () => {
    env.key = "table:11";
    env.task = tasks[0];
    return runInNewContext(compile(`(${retainedOnClick.getText(ast)})`), env)();
  };
  return { press, pressRetained, env, requests, errors, tasks, flush, releaseStart,
    now: value => { clock = value; },
    runTimers: () => { for (const [id, timer] of timers) if (timer.at <= clock) { timers.delete(id); timer.callback(); } },
    refreshes: () => nextRefresh };
}

test("simple-cook countdown snapshots configured duration, cancels and rejects stale polling state", async () => {
  const h = harness();
  const item = { ...task(30, "WAITING"), simpleCook: true };
  h.env.tasksRef.current = [item];
  h.env.completionCountdownSeconds = 7;
  const undo = h.env.beginAddonCountdown(item);
  assert.ok(undo);
  assert.equal(h.env.beginAddonCountdown(item), null);
  h.now(6999); h.runTimers(); assert.equal(h.requests.length, 0);
  h.env.completionCountdownSeconds = 1;
  h.env.tasksRef.current = [{ ...item }];
  h.now(7000); h.runTimers(); assert.deepEqual(h.requests.map(r => r.action), ["SIMPLE_COMPLETE"]);
  await assert.rejects(undo());
  h.env.handleStatusButton(item);
  h.env.handleStatusButton(item);
  h.now(9000); h.runTimers(); assert.equal(h.requests.length, 1);
  h.env.beginAddonCountdown(item);
  h.env.tasksRef.current = [{ ...item, changedAtMs: item.changedAtMs + 1 }];
  h.now(10000); h.runTimers(); assert.equal(h.requests.length, 1);
});

test("simple tasks from different sessions retain independent configured countdowns", () => {
  const h = harness();
  const fixtures = ["POS_DINE_IN", "POS_TAKEOUT", "QR_DINE_IN", "QR_TAKEOUT"].map((origin, index) => ({
    ...task(40 + index, "WAITING"), sessionId: 100 + index, simpleCook: true, origin,
  }));
  h.env.tasksRef.current = fixtures;
  h.env.completionCountdownSeconds = 2;
  for (const item of fixtures) h.env.handleStatusButton(item);
  h.env.handleStatusButton(fixtures[1]);
  h.now(1999); h.runTimers(); assert.equal(h.requests.length, 0);
  h.now(2000); h.runTimers();
  assert.deepEqual(h.requests.map(r => r.taskId), [40, 42, 43]);
  assert.ok(h.requests.every(r => r.action === "SIMPLE_COMPLETE"));
});

for (const section of ["preparing", "completed"]) test(`${section} table button undoes mixed requests via their real response identities`, async () => {
  const h = harness(section, { deferStart: true });
  h.press();
  await h.flush();
  assert.deepEqual(h.requests.map(request => request.action), ["REQUEST", "REQUEST_COMPLETION", "START_VISIBLE"]);
  assert.deepEqual(h.requests[0].tasks.map(item => item.taskId).sort(), [1, 2, 8]);
  assert.equal(h.env.addonCountdownTimers.current.size, 1);

  h.now(1500);
  h.env.tasksRef.current = [task(99, "WAITING")]; // A poll changes the visible rows.
  h.press(h.env.tasksRef.current);
  h.press(h.env.tasksRef.current);
  await h.flush();
  assert.deepEqual(h.requests.slice(3).map(request => request.action), ["CANCEL", "CANCEL_COMPLETION"]);
  assert.equal(h.env.addonCountdownTimers.current.size, 0);
  h.releaseStart();
  await h.flush();
  assert.deepEqual(h.requests.slice(3), [
    { url: "/api/kitchen/tables/9/complete", action: "CANCEL", requestId: "complete-9", requestedAtMs: 10001, tableGesture: true },
    { url: "/api/kitchen/tasks/4", action: "CANCEL_COMPLETION", expectedStatus: "COOKING",
      expectedChangedAtMs: 14, expectedRequestAtMs: 10002, tableSessionId: 9 },
    { url: "/api/kitchen/tables/9/start", action: "UNDO", batchStartId: "start-9", taskIds: [5, 50] },
  ]);
  h.press(h.env.tasksRef.current);
  h.now(3100);
  h.runTimers();
  await h.flush();
  assert.equal(h.requests.length, 6);
  assert.deepEqual(h.errors, []);
});

test("the retained table button can cancel after all rows disappear and cannot start a new batch", async () => {
  const h = harness();
  h.press();
  await h.flush();
  h.env.tasksRef.current = [];
  h.now(2000);
  h.pressRetained();
  await h.flush();
  assert.deepEqual(new Set(h.requests.slice(3).map(r => r.action)), new Set(["UNDO", "CANCEL", "CANCEL_COMPLETION"]));
  h.now(3001);
  h.pressRetained();
  await h.flush();
  assert.equal(h.requests.length, 6);
});

test("failed starts add no undo, cancellation failures surface and a refresh is requested", async () => {
  const h = harness("preparing", { failStart: true, failCancel: true });
  h.press();
  await h.flush();
  const before = h.refreshes();
  h.now(2000);
  h.press();
  await h.flush();
  assert.deepEqual(h.requests.slice(3).map(r => r.action), ["CANCEL", "CANCEL_COMPLETION"]);
  assert.ok(h.errors.some(error => error.includes("일부 품목")));
  assert.ok(h.refreshes() > before);
});

test("expired gestures and new visits never send cancellation for the previous operation", async () => {
  const expired = harness();
  expired.press();
  await expired.flush();
  expired.now(3001);
  expired.press([task(99, "WAITING")]);
  await expired.flush();
  assert.equal(expired.requests.at(-1).action, "START_VISIBLE");
  assert.equal(expired.requests.length, 4);

  const newVisit = harness();
  newVisit.press();
  await newVisit.flush();
  newVisit.now(1000);
  newVisit.press([{ ...task(99, "WAITING"), sessionId: 10 }]);
  await newVisit.flush();
  assert.deepEqual(newVisit.requests.at(-1), { url: "/api/kitchen/tables/10/start", action: "START_VISIBLE", waiting: [{ taskId: 99, changedAtMs: 109 }] });
  assert.equal(newVisit.requests.length, 4);
});
