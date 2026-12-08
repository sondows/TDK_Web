import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { isExternalAdminPathAllowed, isExternalKdsPath } from "./host-access.ts";
import * as model from "./kds-model.ts";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const compile = source => ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React,
} }).outputText;
const client = ts.createSourceFile("KitchenClient.tsx", read("../app/kitchen/KitchenClient.tsx"),
  ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const callbacks = new Map();
let settingsMarkup;
function visit(node) {
  if (ts.isVariableDeclaration(node) && node.initializer && ts.isCallExpression(node.initializer) &&
    node.initializer.expression.getText(client) === "useCallback") {
    callbacks.set(node.name.getText(client), node.initializer.arguments[0].getText(client));
  }
  if (ts.isConditionalExpression(node) && node.condition.getText(client) === 'section === "settings"' &&
    ts.isJsxElement(node.whenTrue)) settingsMarkup = node.whenTrue.getText(client);
  ts.forEachChild(node, visit);
}
visit(client);

const initial = { boilTimeOptions: [8, 6, 4], defaultBoilTimeMinutes: 6 };
const saved = { ...initial, defaultBoilTimeMinutes: 8 };
const replacement = { boilTimeOptions: [9, 7, 2], defaultBoilTimeMinutes: 7 };
const makeRequest = body => new Request("http://localhost/api/kitchen/cooking-settings", {
  method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});

test("the default-time route is registered as a KDS PATCH endpoint", () => {
  const route = "/api/kitchen/cooking-settings";
  const manifest = JSON.parse(read("./api-route-manifest.json"));
  assert.deepEqual(manifest.find(entry => entry.path === route)?.methods, ["PATCH"]);
  assert.equal(isExternalKdsPath(route), true);
  assert.equal(isExternalAdminPathAllowed(route, "PATCH"), false);
});

test("the KDS write route requires KDS staff and accepts only a default time", async () => {
  const loadedModule = { exports: {} };
  const calls = [];
  let staff = null;
  runInNewContext(compile(read("../app/api/kitchen/cooking-settings/route.ts")), {
    Response, module: loadedModule, exports: loadedModule.exports, require: name => ({
      "@/lib/kds-model": model,
      "@/lib/kds-auth": { getCurrentKdsStaff: async () => staff },
      "@/lib/kds-cooking-settings": {
        setKdsDefaultBoilTime: async (minutes, staffId) => {
          calls.push([minutes, staffId]);
          if (minutes === 4) throw new Error("write failed");
          return initial.boilTimeOptions.includes(minutes) ? saved : null;
        },
      },
    })[name],
  });
  const { PATCH } = loadedModule.exports;
  assert.equal((await PATCH(makeRequest({ defaultBoilTimeMinutes: 8 }))).status, 401);
  staff = { staffId: 27 };
  for (const body of [null, { defaultBoilTimeMinutes: "8" }, { defaultBoilTimeMinutes: 61 },
    { defaultBoilTimeMinutes: 8, boilTimeOptions: [8, 6, 2] }, { defaultBoilTimeMinutes: 8, settingKey: "other" }]) {
    assert.equal((await PATCH(makeRequest(body))).status, 400);
  }
  assert.deepEqual(calls, []);
  assert.equal((await PATCH(makeRequest({ defaultBoilTimeMinutes: 3 }))).status, 409);
  assert.equal((await PATCH(makeRequest({ defaultBoilTimeMinutes: 4 }))).status, 500);
  const response = await PATCH(makeRequest({ defaultBoilTimeMinutes: 8 }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { success: true, cookingSettings: saved });
  assert.deepEqual(calls, [[3, 27], [4, 27], [8, 27]]);
});

function clientHarness() {
  const ref = current => ({ current });
  const noop = () => {};
  const requests = [];
  const env = {
    ...model, React, Error, performance, loadedCookingSettings: null, cookingSettings: null, savingDefaultBoilTime: false,
    cookingSettingsWrite: ref({ pending: false, revision: 0 }), refreshRequestId: ref(0), refreshInFlight: ref(false),
    knownIds: ref(null), tableCompletionCancelIntents: ref(new Map()), potStartGestures: ref(new Map()), tasksRef: ref([]),
    soundEnabled: false, touchSoundEnabled: true, playNotice: noop, enableSound: noop, toggleTouchSound: noop,
    router: { refresh: noop }, setError: noop, setLoading: noop, setSpicyAlerts: noop, setNow: noop, setTasks: noop,
    setSavingDefaultBoilTime: saving => { env.savingDefaultBoilTime = saving; },
    setDefaultBoilTimeError: value => { env.error = value; },
    setCookingSettings: settings => { env.loadedCookingSettings = env.cookingSettings = settings; },
    readJsonResponse: response => response.json(),
    fetch: (url, init) => new Promise(resolve => requests.push({ url, init, resolve })),
    completionCountdownSeconds: 3, clockOffset: 0,
    setChoiceTaskId: noop, setSelectedBoilTime: noop, setBoilTimeChoiceStartedAtMs: noop, setBoilTimeChoiceCountdownSeconds: noop,
    boilTimeChoiceTimer: ref(null), boilTimeChoiceInputButton: ref(null), selectedBoilTimeRef: ref(null),
  };
  for (const name of ["refresh", "saveDefaultBoilTime", "startBoilTimeChoice"]) {
    env[name] = runInNewContext(compile("(" + callbacks.get(name) + ")"), env);
  }
  const reply = (index, status, body) => requests[index].resolve(Response.json(body, { status }));
  return { env, requests, reply,
    render: () => renderToStaticMarkup(runInNewContext(compile("(" + settingsMarkup + ")"), env)) };
}

test("settings show the shared choices in ADM order and preserve the active selection until save succeeds", async () => {
  const { env, requests, reply, render } = clientHarness();
  assert.doesNotMatch(render(), /aria-pressed="true"[^>]*>5분/);
  const readSettings = env.refresh();
  reply(0, 200, { success: true, tasks: [], cookingSettings: initial });
  assert.equal(await readSettings, true);
  const before = render();
  assert.match(before, /외부 끓임 시간[\s\S]*주문 알림음[\s\S]*터치 효과음[\s\S]*수동 갱신/);
  assert.match(before, /aria-pressed="false"[^>]*>8분[\s\S]*aria-pressed="true"[^>]*>6분[\s\S]*aria-pressed="false"[^>]*>4분/);
  await env.saveDefaultBoilTime(6);
  assert.equal(requests.length, 1);

  const change = env.saveDefaultBoilTime(8);
  assert.match(render(), /aria-pressed="true"[^>]*disabled=""[^>]*>6분/);
  await env.saveDefaultBoilTime(4);
  assert.equal(requests.length, 2);
  assert.equal(requests[1].url, "/api/kitchen/cooking-settings");
  assert.equal(requests[1].init.method, "PATCH");
  assert.deepEqual(JSON.parse(requests[1].init.body), { defaultBoilTimeMinutes: 8 });
  reply(1, 200, { success: true, cookingSettings: saved });
  await change;
  assert.match(render(), /aria-pressed="true"[^>]*>8분/);

  const failed = env.saveDefaultBoilTime(4);
  reply(2, 500, { success: false, message: "save failed" });
  await failed;
  assert.equal(env.error, "save failed");
  assert.match(render(), /aria-pressed="true"[^>]*>8분/);
});

test("a delayed poll cannot revert a saved default and the next refresh picks up ADM changes", async () => {
  const { env, reply, render } = clientHarness();
  env.setCookingSettings(initial);
  const stale = env.refresh();
  const change = env.saveDefaultBoilTime(8);
  reply(1, 200, { success: true, cookingSettings: saved });
  await change;
  reply(0, 200, { success: true, tasks: [], cookingSettings: initial });
  assert.equal(await stale, true);
  assert.equal(env.cookingSettings.defaultBoilTimeMinutes, 8);

  const otherDevice = clientHarness();
  const initialRead = otherDevice.env.refresh();
  otherDevice.reply(0, 200, { success: true, tasks: [], cookingSettings: saved });
  assert.equal(await initialRead, true);
  assert.match(otherDevice.render(), /aria-pressed="true"[^>]*>8분/);

  const newRead = env.refresh();
  reply(2, 200, { success: true, tasks: [], cookingSettings: replacement });
  assert.equal(await newRead, true);
  assert.match(render(), /aria-pressed="false"[^>]*>9분[\s\S]*aria-pressed="true"[^>]*>7분[\s\S]*aria-pressed="false"[^>]*>2분/);
});

test("a new boil-time choice uses the saved default while an open choice keeps its original minutes", async () => {
  const { env, reply } = clientHarness();
  const autoSelected = [];
  let timerCallback;
  env.window = { setTimeout: callback => { timerCallback = callback; return 1; }, clearTimeout() {} };
  env.tasksRef.current = [{ taskId: 12, status: "COOKING", completionRequestedAtMs: null }];
  env.setCookingSettings(initial);
  const choose = () => env.startBoilTimeChoice(12, (_, minutes) => autoSelected.push(minutes));
  choose();
  const change = env.saveDefaultBoilTime(8);
  reply(0, 200, { success: true, cookingSettings: saved });
  await change;
  timerCallback();
  choose();
  timerCallback();
  assert.deepEqual(autoSelected, [6, 8]);
});
