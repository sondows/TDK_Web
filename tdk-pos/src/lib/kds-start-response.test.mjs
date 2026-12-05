import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("../app/kitchen/KitchenClient.tsx", import.meta.url), "utf8");
const ast = ts.createSourceFile("KitchenClient.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const declarations = new Map();
const visit = node => {
  if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) declarations.set(node.name.text, node);
  ts.forEachChild(node, visit);
};
visit(ast);
const helper = declarations.get("buildStartedTaskPatch");
const compile = text => ts.transpileModule(text, { compilerOptions: {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
} }).outputText;
const load = (name, environment) => runInNewContext(compile(
  (helper ? `const ${helper.getText(ast)};\n` : "") +
  `(${declarations.get(name).initializer.arguments[0].getText(ast)})`), environment);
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
    pendingTableSessionIds: new Set(), pendingStartTableIds: new Set(),
    kdsStartUndoWindowMs: () => 5000, activeKdsTableTasks: values => values,
    getKdsTableButtonAction: () => ({ action: "START" }),
    taskStartOperations: ref(new Map()), queuedCompletionAfterStart: ref(new Map()),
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
