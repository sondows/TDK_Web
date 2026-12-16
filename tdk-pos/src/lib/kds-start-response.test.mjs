import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as kdsModel from "./kds-model.ts";
import { activeKdsTableTasks } from "./kds-party-grouping.ts";

const source = readFileSync(new URL("../app/kitchen/KitchenClient.tsx", import.meta.url), "utf8");
const ast = ts.createSourceFile("KitchenClient.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const declarations = new Map();
const tableMenuAttributes = new Map();
let boilChoiceClick;
const visit = node => {
  if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) declarations.set(node.name.text, node);
  if (ts.isJsxOpeningElement(node) && node.tagName.getText(ast) === "button") {
    const attributes = new Map(node.attributes.properties.map(attr => [attr.name?.getText(ast), attr.initializer?.expression]));
    for (const name of ["data-kds-menu-task", "data-kds-status-task"]) {
      if (attributes.has(name)) tableMenuAttributes.set(name, attributes);
    }
    const click = attributes.get("onClick");
    if (click?.getText(ast).includes("if (potBoilChoiceOpen)")) boilChoiceClick = click;
  }
  ts.forEachChild(node, visit);
};
visit(ast);
const helper = declarations.get("buildStartedTaskPatch");
const compile = text => ts.transpileModule(text, { compilerOptions: {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
} }).outputText;
const load = (name, environment) => runInNewContext(compile(
  `(() => { const ${helper.getText(ast)}; return (${declarations.get(name).initializer.arguments[0].getText(ast)}); })()`), environment);
const patch = runInNewContext(compile(`(${helper.initializer.getText(ast)})`));
const plain = value => JSON.parse(JSON.stringify(value));
const waiting = taskId => ({ taskId, sessionId: 9, kind: "SOLO", status: "WAITING", changedAtMs: 100,
  startedAtMs: null, simpleCook: false, cancelled: false, completionRequestedAtMs: null, marker: taskId });

// Exported only from this test module for the one-off pre/post handler comparison.
export function startResponseHarness(options = {}, overrideLoad = load) {
  const trace = [], ref = current => ({ current });
  const tasks = [waiting(1), waiting(2), waiting(3)];
  let state = tasks;
  const environment = { Map, Set, Error, Date: { now: () => 10000 }, performance: { now: () => 100 },
    clockOffset: 200, completionCountdownSeconds: 5, serverNow: 10200, pendingId: null,
    hasSeparatePotControls: task => task.kind === "POT" && !task.simpleCook,
    elapsedSincePotStart: () => null,
    pendingTableSessionIds: new Set(), pendingStartTableIds: new Set(),
    kdsStartUndoWindowMs: () => 5000, activeKdsTableTasks: values => values,
    getKdsTableButtonAction: () => ({ action: "START" }),
    taskStartOperations: ref(new Map()), potStartGestures: ref(new Map()), queuedCompletionAfterStart: ref(new Map()),
    menuActionInFlight: ref(false), statusActionInFlight: ref(new Set()),
    activeMutations: ref(0), refreshRequestId: ref(0), tableActionInFlight: ref(new Set()),
    batchStarting: ref(new Set()), tableStartBatches: ref(new Map()), tableStartOperations: ref(new Map()),
    tableCompletionRequestOperations: ref(new Map()),
    clearBoilTimeChoice: () => trace.push(["clearBoil"]),
    markClickPaint: label => response => trace.push(["timing", label, response.status]),
    projectTasks: (ids, project) => trace.push(["projection", [...ids], tasks.filter(task => ids.includes(task.taskId)).map(task => plain(project(task)))]),
    clearProjection: ids => trace.push(["clearProjection", [...ids]]),
    setTasks: update => { state = update(state); trace.push(["state", plain(state)]); },
    setError: message => trace.push(["error", message]),
    setNow: value => trace.push(["now", value]),
    setPendingId: value => trace.push(["pendingId", value]),
    router: { refresh: () => trace.push(["routerRefresh"]) },
    refresh: async () => { trace.push(["refresh"]); options.onRefresh?.(environment); return false; },
    advanceCookingTableTasks: async (...args) => trace.push(["advance", plain(args)]),
    readJsonResponse: async response => response.body,
    fetch: async (url, init) => {
      trace.push(["request", url, plain(init)]);
      options.onFetch?.(environment);
      return { ok: options.ok ?? true, status: options.status ?? 200,
        url, body: options.response ?? { success: true, changedAtMs: 21000, startedAtMs: 20000,
          batchStartId: "batch-1", taskIds: [1, 2], startUndoWindowMs: 7000 } };
    },
  };
  let refTasks = tasks;
  environment.tasksRef = Object.defineProperty({}, "current", {
    get: () => refTasks,
    set: value => { refTasks = value; trace.push(["ref", plain(value)]); },
  });
  for (const key of ["setPendingStartTaskIds", "setPendingCompletionTaskIds", "setPendingTableSessionIds", "setPendingStartTableIds",
    "setPendingTableCompletionRequestIds"]) {
    let value = new Set();
    environment[key] = update => { value = update(value); trace.push([key, [...value]]); };
  }
  const invoke = async (kind, button = "MENU", selectedPotTasks = false) => {
    if (kind === "single") await overrideLoad("startTaskOptimistically", environment)(tasks[0], button);
    else await overrideLoad("handleTableButton", environment)({ sessionId: 9, tasks: tasks.slice(0, 2) }, selectedPotTasks, button);
    return { trace, tasks: plain(state), refTasks: plain(refTasks),
      mutations: environment.activeMutations.current, operations: environment.taskStartOperations.current.size,
      tableOperations: environment.tableStartOperations.current.size, queued: plain([...environment.queuedCompletionAfterStart.current]) };
  };
  return { environment, invoke };
}

function menuClickHarness({ grouped = false, delayed = false, simpleCook = false, statusButton = false, statusPot = false, completed = false } = {}) {
  const ref = current => ({ current });
  const isPot = !simpleCook && (!statusButton || statusPot);
  const pot = id => ({ ...waiting(id), kind: isPot ? "POT" : "SOLO", simpleCook,
    postCookTimerEligible: isPot, bulkStartId: null, completionRequestScope: null, boilTimeMinutes: null });
  const initial = simpleCook ? [{ ...pot(1), status: "DONE", simpleCookUndoUntilMs: 13000 }]
    : grouped ? [pot(1), pot(2)] : [pot(1)];
  if (completed) for (const task of initial) task.status = "DONE";
  const addon = { ...waiting(8), displayOnlyAsAddon: true };
  if (completed) addon.status = "DONE";
  if (isPot) initial[0].displayAddonTaskIds = [8];
  let serverTasks = isPot ? [...initial, addon] : initial;
  let state = serverTasks;
  let mono = 100;
  let choice = null;
  let visiblePotIds;
  let release;
  const responseGate = new Promise(resolve => { release = resolve; });
  const requests = [], errors = [], projection = new Map();
  const env = {
    ...kdsModel, activeKdsTableTasks, Error, performance: { now: () => mono },
    Date: { now: () => 9900 + mono }, serverNow: 10000, clockOffset: 0, completionCountdownSeconds: 5,
    section: simpleCook || completed ? "completed" : "preparing", pendingId: null, choiceTaskId: null, potBoilChoiceId: null,
    lastCompletedMenuClick: ref(null), resetInFlight: ref(new Set()),
    pendingTableSessionIds: new Set(), pendingStartTableIds: new Set(), pendingStartTaskIds: new Set(),
    batchStartingIds: new Set(), pendingCompletionTaskIds: new Set(), pendingTableCompletionFinalizeIds: new Set(),
    pendingTableCompletionRequestIds: new Set(), router: { refresh() {} },
    cookingSettings: { defaultBoilTimeMinutes: 5 },
    tasksRef: ref(serverTasks), activeMutations: ref(0), refreshRequestId: ref(0), menuActionInFlight: ref(false),
    markClickPaint: () => () => {}, readJsonResponse: async response => response.body,
    setError: value => { if (value) errors.push(value); },
    setResetError: value => { if (value) errors.push(value); },
    setNow() {}, setRefreshKey() {}, setClockOffset() {}, setSelectedBoilTime() {}, setChoiceTaskId() {}, stopCountdownFlash() {},
    clearLocalTableCompletion() {},
    setPendingId: value => { env.pendingId = value; },
    setPotBoilChoiceId: value => { choice = value; env.potBoilChoiceId = value; },
    clearBoilTimeChoice: () => { choice = null; env.potBoilChoiceId = null; },
    projectTasks: (ids, patch) => { for (const id of ids) projection.set(id, patch()); },
    clearProjection: ids => { for (const id of ids) projection.delete(id); },
    setTasks: update => { state = update(state); },
    refresh: async () => { state = structuredClone(serverTasks); env.tasksRef.current = state; return true; },
    fetch: async (url, init) => {
      const body = JSON.parse(init.body);
      requests.push({ url, ...body });
      let result = { success: true };
      if (body.action === "RESET_TO_WAITING") {
        const ids = body.resetTasks.map(item => item.taskId);
        serverTasks = serverTasks.map(task => ids.includes(task.taskId) ? { ...task, status: "WAITING", startedAtMs: null, changedAtMs: 20000 } : task);
        result = { success: true, taskIds: ids, linkedAddonTaskIds: isPot ? [8] : [], status: "WAITING", sessionId: 9, changedAtMs: 20000 };
      } else if (body.action === "START" || (["MENU", "STATUS"].includes(body.action) && body.expectedStatus === "WAITING")) {
        if (delayed) await responseGate;
        const ids = body.taskIds ?? [1];
        const version = 9900 + mono;
        serverTasks = serverTasks.map(task => ids.includes(task.taskId) || task.taskId === 8 ? {
          ...task, status: "COOKING", previousStatus: "WAITING", changedAtMs: version, startedAtMs: version,
          startSource: body.startSource ?? body.action, bulkStartId: grouped ? "pot-batch" : null, startUndoWindowMs: 5000,
        } : task);
        result = { ...result, batchStartId: "pot-batch", taskIds: [...ids, 8], startedAtMs: version, changedAtMs: version, startUndoWindowMs: 5000 };
      } else if (["UNDO", "MENU", "STATUS", "SIMPLE_COMPLETE"].includes(body.action)) {
        serverTasks = serverTasks.map(task => ({ ...task, status: "WAITING", startedAtMs: null, changedAtMs: 9900 + mono, startSource: null, bulkStartId: null }));
      } else if (body.action === "REQUEST" || body.action === "REQUEST_COMPLETION") {
        const requestedAtMs = 9900 + mono;
        const isTable = body.action === "REQUEST";
        serverTasks = serverTasks.map(task => ({ ...task, completionRequestedAtMs: requestedAtMs,
          completionRequestId: isTable ? "pot-completion" : null, completionRequestScope: isTable ? "TABLE" : "TASK" }));
        result = { ...result, requestedAtMs, requestId: "pot-completion", completionCountdownSeconds: 3 };
      } else if (body.action === "CANCEL" || body.action === "CANCEL_COMPLETION") {
        serverTasks = serverTasks.map(task => ({ ...task, completionRequestedAtMs: null,
          completionRequestId: null, completionRequestScope: null }));
        result.cancelled = true;
      } else if (body.action === "SET_BOIL_TIME") {
        const ids = body.boilTasks.map(task => task.taskId);
        result = { ...result, taskIds: ids, boilTimeMinutes: body.postCookTimerMinutes };
        serverTasks = serverTasks.map(task => ids.includes(task.taskId) ? { ...task, boilTimeMinutes: result.boilTimeMinutes } : task);
      }
      return { ok: true, status: 200, url, body: result };
    },
  };
  for (const name of ["taskStartOperations", "potStartGestures", "tableStartOperations", "tableStartBatches",
    "tableCompletionRequestOperations", "taskCompletionTimers", "addonCountdownTimers", "completionRequestOperations",
    "queuedCompletionAfterStart", "tableCompletionCancelIntents", "tableCompletionTimers"]) env[name] = ref(new Map());
  for (const name of ["tableActionInFlight", "statusActionInFlight", "batchStarting", "taskCompletionFinalizeInFlight",
    "tableCompletionFinalizeInFlight"]) env[name] = ref(new Set());
  for (const name of ["pendingTableSessionIds", "pendingStartTableIds", "pendingStartTaskIds", "pendingCompletionTaskIds",
    "pendingTableCompletionRequestIds"]) {
    env["set" + name[0].toUpperCase() + name.slice(1)] = update => { env[name] = update(env[name]); };
  }
  const potPredicate = declarations.get("hasSeparatePotControls").initializer;
  env.hasSeparatePotControls = runInNewContext(compile(`(${potPredicate.getText(ast)})`));
  env.canCountDownAddon = () => false;
  env.canCountDownSimpleCook = () => false;
  for (const name of ["startTaskOptimistically", "requestPendingTaskStartUndo", "act", "changeStatus", "saveBoilTime", "elapsedSincePotStart",
    "handleIndividualTaskButton", "handleStatusButton", "handleTableButton", "toggleSimpleCookCompletion",
    "advanceCookingTableTasks", "cancelPotCompletion", "startWaitingTableTasks", "resetCompletedMenu"]) env[name] = load(name, env);
  const configureButton = () => {
    const row = state.filter(task => !task.displayOnlyAsAddon && (!visiblePotIds || visiblePotIds.includes(task.taskId)))
      .map(task => ({ ...task, ...projection.get(task.taskId) }));
    Object.assign(env, { row, task: row[0], tasks: state, table: { sessionId: 9 }, groupedPot: row.length > 1, potActionKey: -row[0].taskId,
      isCooking: row[0].status === "COOKING", canUndoSimpleCook: simpleCook, boilChoiceOpen: choice !== null,
      potBoilChoiceOpen: choice !== null, isPendingCompletionRequest: false,
      isCompletionCountdown: row[0].completionRequestedAtMs !== null,
      addonSubmitting: false, addonCountdownActive: false, tableWideCompletion: false });
  };
  const click = () => {
    configureButton();
    const attributes = tableMenuAttributes.get(statusButton ? "data-kds-status-task" : "data-kds-menu-task");
    assert.equal(Boolean(runInNewContext(compile(`(${attributes.get("disabled").getText(ast)})`), env)), false);
    runInNewContext(compile(`(${attributes.get("onClick").getText(ast)})`), env)();
  };
  const choose = minutes => {
    configureButton();
    env.minutes = minutes;
    runInNewContext(compile(`(${boilChoiceClick.getText(ast)})`), env)();
  };
  return { click, choose, release, now: value => { mono = value; }, poll: env.refresh,
    showPotRow: ids => { visiblePotIds = ids; },
    requests, errors, choice: () => choice, state: () => state, flush: () => new Promise(resolve => setImmediate(resolve)) };
}

for (const grouped of [false, true]) {
  test(`completed ${grouped ? "grouped" : "single"} pot menu double click calls the reset API`, async () => {
    const h = menuClickHarness({ grouped, completed: true });
    h.click();
    assert.equal(h.requests.length, 0);
    h.now(250);
    h.click();
    h.click();
    await h.flush();
    assert.equal(h.requests.length, 1);
    assert.equal(h.requests[0].action, "RESET_TO_WAITING");
    assert.equal(h.requests[0].tableSessionId, 9);
    assert.deepEqual(h.requests[0].resetTasks, (grouped ? [1, 8, 2] : [1, 8]).map(taskId => ({ taskId, changedAtMs: 100 })));
    await h.poll();
    assert.ok(h.state().every(task => task.status === "WAITING"));
    assert.deepEqual(h.errors, []);
  });
}

test("different completed menu buttons and expired clicks do not issue a reset", async () => {
  const h = menuClickHarness({ grouped: true, completed: true });
  h.showPotRow([1]);
  h.click();
  h.now(200);
  h.showPotRow([2]);
  h.click();
  h.now(1000);
  h.click();
  await h.flush();
  assert.equal(h.requests.length, 0);
});

for (const grouped of [false, true]) {
  const name = grouped ? "grouped" : "single";
  test(`right status button undoes its ${name} pot and linked add-on after polling`, async () => {
    const h = menuClickHarness({ grouped, statusButton: true, statusPot: true });
    h.click();
    await h.flush();
    await h.poll();
    assert.ok(h.state().every(task => task.status === "COOKING" && task.startedAtMs === 10000));
    h.now(2900);
    h.click();
    await h.flush();
    assert.deepEqual(h.requests.map(request => request.action), grouped ? ["START", "UNDO"] : ["STATUS", "STATUS"]);
    if (grouped) {
      assert.equal(h.requests[0].startSource, "STATUS");
      assert.equal(h.requests[1].batchStartId, "pot-batch");
      assert.deepEqual(h.requests[1].taskIds, [1, 2, 8]);
    } else {
      assert.equal(h.requests[1].expectedStatus, "COOKING");
      assert.equal(h.requests[1].expectedChangedAtMs, 10000);
    }
    assert.ok(h.state().every(task => task.status === "WAITING" && task.startedAtMs === null));
    assert.deepEqual(h.errors, []);
  });

  test(`right status button queues ${name} pot undo once before the first response`, async () => {
    const h = menuClickHarness({ grouped, statusButton: true, statusPot: true, delayed: true });
    h.click();
    h.now(1600);
    h.click();
    if (grouped) h.click();
    assert.equal(h.requests.length, 1);
    h.now(3800);
    h.release();
    await h.flush();
    assert.deepEqual(h.requests.map(request => request.action), grouped ? ["START", "UNDO"] : ["STATUS", "STATUS"]);
    assert.equal(h.requests[1].queuedUndoDelayMs, 1500);
    assert.ok(h.state().every(task => task.status === "WAITING" && task.startedAtMs === null));
    assert.deepEqual(h.errors, []);
  });

  test(`right status button requests and cancels ${name} pot completion after the original deadline`, async () => {
    const h = menuClickHarness({ grouped, statusButton: true, statusPot: true, delayed: true });
    h.click();
    h.now(2700);
    h.release();
    await h.flush();
    await h.poll();
    h.now(3101);
    h.click();
    await h.flush();
    assert.deepEqual(h.requests.map(request => request.action), grouped ? ["START", "REQUEST"] : ["STATUS", "REQUEST_COMPLETION"]);
    await h.poll();
    assert.ok(h.state().every(task => task.status === "COOKING" && task.completionRequestedAtMs === 13001));
    h.now(3600);
    h.click();
    await h.flush();
    assert.equal(h.requests.length, 3);
    assert.equal(h.requests[2].action, grouped ? "CANCEL" : "CANCEL_COMPLETION");
    assert.ok(h.state().every(task => task.status === "COOKING" && task.completionRequestedAtMs === null));
    assert.deepEqual(h.errors, []);
  });
}

test("right status button retains the full STATUS batch when polling changes the visible pot row", async () => {
  const h = menuClickHarness({ grouped: true, statusButton: true, statusPot: true });
  h.click();
  await h.flush();
  await h.poll();
  h.showPotRow([1]);
  h.now(900);
  h.click();
  await h.flush();
  assert.deepEqual(h.requests.map(request => request.action), ["START", "UNDO"]);
  assert.equal(h.requests[1].batchStartId, "pot-batch");
  assert.deepEqual(h.requests[1].taskIds, [1, 2, 8]);
  assert.ok(h.state().every(task => task.status === "WAITING" && task.startedAtMs === null));
  assert.deepEqual(h.errors, []);
});

for (const grouped of [false, true]) {
  test(`kitchen ${grouped ? "grouped" : "single"} pot menu click undoes its acknowledged start after polling`, async () => {
    const h = menuClickHarness({ grouped });
    h.click();
    await h.flush();
    assert.ok(h.state().every(task => task.status === "COOKING"));
    await h.poll();
    h.now(2400);
    h.click();
    await h.flush();
    assert.equal(h.choice(), null);
    assert.deepEqual(h.requests.map(request => request.action), grouped ? ["START", "UNDO"] : ["MENU", "MENU"]);
    if (grouped) assert.deepEqual(h.requests[1].taskIds, [1, 2, 8]);
    else assert.equal(h.requests[1].expectedChangedAtMs, 10000);
    assert.ok(h.state().every(task => task.status === "WAITING" && task.startedAtMs === null));
    assert.deepEqual(h.errors, []);
  });

  test(`kitchen ${grouped ? "grouped" : "single"} pot menu click queues exactly one undo before acknowledgment`, async () => {
    const h = menuClickHarness({ grouped, delayed: true });
    h.click();
    h.now(1700);
    h.click();
    if (grouped) h.click();
    assert.equal(h.choice(), null);
    assert.equal(h.requests.length, 1);
    h.now(3800);
    h.release();
    await h.flush();
    assert.equal(h.requests.length, 2);
    assert.equal(h.requests[1].action, grouped ? "UNDO" : "MENU");
    assert.equal(h.requests[1].queuedUndoDelayMs, 1600);
    assert.ok(h.state().every(task => task.status === "WAITING"));
    assert.deepEqual(h.errors, []);
  });

  test(`kitchen ${grouped ? "grouped" : "single"} pot menu uses the original deadline and saves a later boil-time choice`, async () => {
    const h = menuClickHarness({ grouped, delayed: true });
    h.click();
    h.now(2600);
    h.release();
    await h.flush();
    await h.poll();
    h.now(3101);
    h.click();
    assert.equal(h.choice(), 1);
    assert.equal(h.requests.length, 1);
    h.choose(10);
    await h.flush();
    assert.equal(h.requests[1].action, "SET_BOIL_TIME");
    assert.equal(h.requests[1].postCookTimerMinutes, 10);
    assert.equal(h.state()[0].boilTimeMinutes, 10);
    assert.deepEqual(h.errors, []);
  });
}

test("store menu can still undo an eligible simple-cook completion", async () => {
  const h = menuClickHarness({ simpleCook: true });
  h.click();
  await h.flush();
  assert.equal(h.requests[0].action, "SIMPLE_COMPLETE");
  assert.equal(h.choice(), null);
  assert.equal(h.state()[0].status, "WAITING");
});

test("the individual status button still undoes its own start through the status API", async () => {
  const h = menuClickHarness({ statusButton: true });
  h.click();
  await h.flush();
  assert.equal(h.state()[0].status, "COOKING");
  h.now(2800);
  h.click();
  await h.flush();
  assert.deepEqual(h.requests.map(request => [request.action, request.expectedStatus]), [
    ["STATUS", "WAITING"], ["STATUS", "COOKING"],
  ]);
  assert.equal(h.state()[0].status, "WAITING");
  assert.deepEqual(h.errors, []);
});

test("start patch retains distinct version/start timestamps, zero values and caller-supplied fallbacks", () => {
  for (const [version, started, source, batch, undo] of [[21000, 20000, "MENU", null, 5000],
    [0, 0, "STATUS", "batch", 0], [-1, -2, "TABLE", null, 7000]]) {
    assert.deepEqual(plain(patch(version, started, source, batch, undo)), {
      status: "COOKING", previousStatus: "WAITING", changedAtMs: version, startedAtMs: started,
      startSource: source, bulkStartId: batch, startUndoWindowMs: undo,
    });
  }
  assert.notEqual(patch(1, 2, "MENU", null, 3), patch(1, 2, "MENU", null, 3));
});

test("single response preserves optimistic paint, ref/state order, fallback and failure cleanup", async () => {
  const result = await startResponseHarness({ response: { success: true, changedAtMs: 21000, startedAtMs: null } }).invoke("single");
  assert.equal(result.tasks[0].startedAtMs, 21000);
  assert.equal(result.tasks[0].changedAtMs, 21000);
  assert.equal(result.tasks[0].startUndoWindowMs, 5000);
  assert.equal(result.tasks[1].status, "WAITING");
  assert.deepEqual(result.tasks, result.refTasks);
  const events = result.trace.map(event => event[0]);
  assert.ok(events.indexOf("projection") < events.indexOf("request"));
  assert.ok(events.indexOf("ref") < events.indexOf("state"));
  assert.ok(events.indexOf("state") < events.indexOf("refresh"));
  assert.ok(events.indexOf("refresh") < events.indexOf("clearProjection"));
  const failure = await startResponseHarness({ ok: false, response: { success: false, message: "start rejected" } }).invoke("single");
  assert.ok(failure.tasks.every(task => task.status === "WAITING"));
  assert.deepEqual(failure.trace.filter(event => event[0] === "error").at(-1), ["error", "start rejected"]);
  assert.equal(failure.trace.filter(event => event[0] === "refresh").length, 1);
  assert.equal(failure.operations, 0);
  assert.equal(failure.mutations, 0);
});

test("table response patches only returned IDs and preserves selected request and batch metadata", async () => {
  const result = await startResponseHarness({ response: { success: true, batchStartId: "batch", taskIds: [2], startedAtMs: 0 } })
    .invoke("table", "STATUS", true);
  assert.equal(result.tasks[0].status, "WAITING");
  assert.equal(result.tasks[1].status, "COOKING");
  assert.equal(result.tasks[1].changedAtMs, 0);
  assert.equal(result.tasks[1].startedAtMs, 0);
  assert.equal(result.tasks[1].bulkStartId, "batch");
  assert.equal(result.tasks[1].startSource, "STATUS");
  assert.equal(result.tasks[1].startUndoWindowMs, 5000);
  assert.equal(result.tasks[2].status, "WAITING");
  const requests = result.trace.filter(event => event[0] === "request");
  assert.equal(requests.length, 1);
  assert.deepEqual(JSON.parse(requests[0][2].body), { action: "START", taskIds: [1, 2], startSource: "STATUS" });
  assert.deepEqual(result.tasks, result.refTasks);
  assert.equal(result.mutations, 0);
});
