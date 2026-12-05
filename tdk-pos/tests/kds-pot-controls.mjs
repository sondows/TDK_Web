import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

export async function verifyPotControls({ base, api, act, menu, fixture, state, row, closeVisit, cancelItem, otherCookie, firstCookie, browser, query }) {
  const settings = (await api("/api/kitchen")).data.cookingSettings;
  const defaultTime = settings.defaultBoilTimeMinutes;
  const [chosenTime, alternateTime] = settings.boilTimeOptions.filter(minutes => minutes !== defaultTime);
  const pot = await menu("매우 긴 이름의 흑돼지김치찌개", "POT", 0, 1);
  const differentPot = await menu("목살김치찌개", "POT", 0, 1);
  const solo = await menu("독립 계란말이", "SOLO", 0);
  const addon = await menu("독립 그룹 찌개첨가", "ADDON", 0);
  const tuna = await menu("참치김치찌개", "POT", 0, 1);
  const tofu = await menu("두부추가 (150g)", "ADDON", 1);
  await query("UPDATE menus SET kds_group_key=? WHERE menu_id=?", [`test-addon-${tofu.id}`, tofu.id]);
  const a = await fixture([pot, solo]);
  const otherVisit = await fixture([differentPot]);
  const b = await fixture([{ ...pot, qty: 2 }]);
  const aPot = a.tasks[pot.name];
  const aDifferent = otherVisit.tasks[differentPot.name];
  const bPot = b.tasks[pot.name];
  assert.equal(bPot.items[0].qty, 2);
  const snapshot = task => ({ taskId: task.taskId, changedAtMs: task.changedAtMs, boilTimeMinutes: task.boilTimeMinutes ?? null });
  const save = (task, minutes, options = {}, group = [task]) => act(task, "SET_BOIL_TIME", {
    postCookTimerMinutes: minutes, boilTasks: group.map(snapshot), ...options,
  });
  const request = (task, options = {}) => act(task, "REQUEST_COMPLETION", {
    completionInputButton: "STATUS", potStatusCompletion: true, ...options,
  });
  const cancel = (task, requestedAtMs) => act(task, "CANCEL_COMPLETION", { expectedRequestAtMs: requestedAtMs });
  const expectTime = async (task, time) => {
    const data = (await api("/api/kitchen", { cookie: otherCookie })).data;
    const current = data.tasks.find(item => item.taskId === task.taskId);
    assert.equal(current.status, "COOKING");
    assert.equal(current.boilTimeMinutes, time);
    return current;
  };

  const simpleVisit = await fixture([{ ...tuna, qty: 2 }, solo, tofu]);
  const simplePot = simpleVisit.tasks[tuna.name];
  const simpleAddon = simpleVisit.tasks[tofu.name];
  await act(simplePot, "STATUS");
  assert.equal((await row(simpleAddon)).status, "COOKING");
  assert.equal((await row(simpleVisit.tasks[solo.name])).status, "WAITING");
  await act(await state(simplePot), "STATUS");
  assert.equal((await row(simplePot)).status, "WAITING");
  assert.equal((await row(simpleAddon)).status, "WAITING");
  await act(await state(simplePot), "STATUS");
  const lateSimple = (await fixture([tofu], simpleVisit.sessionId, "COOKING")).tasks[tofu.name];
  const simpleCooking = await Promise.all([simplePot, simpleAddon, lateSimple].map(task => state(task)));
  const simpleRequest = (await api(`/api/kitchen/tables/${simpleVisit.sessionId}/complete`, {
    body: { action: "REQUEST", selectedPotTasks: true, potStatusCompletion: true,
      tasks: simpleCooking.map(task => ({ taskId: task.taskId, status: task.status, changedAtMs: task.changedAtMs })) },
  })).data;
  await delay(3200);
  const simpleFinished = (await api(`/api/kitchen/tables/${simpleVisit.sessionId}/complete`, {
    body: { action: "FINALIZE", requestId: simpleRequest.requestId, requestedAtMs: simpleRequest.requestedAtMs },
  })).data;
  assert.ok(["COMPLETED", "ALREADY_COMPLETED"].includes(simpleFinished.outcome));
  for (const task of [simplePot, simpleAddon, lateSimple]) assert.equal((await row(task)).status, "DONE");
  assert.equal((await row(simpleVisit.tasks[solo.name])).status, "WAITING");

  // Different recipe keys in one cooking window must use the existing grouped
  // start, timer and completion snapshot paths, retaining both persisted tasks.
  const mixedPotVisit = await fixture([pot, differentPot]);
  const mixedPotTasks = [mixedPotVisit.tasks[pot.name], mixedPotVisit.tasks[differentPot.name]];
  const mixedIds = mixedPotTasks.map(task => task.taskId).sort((x, y) => x - y);
  assert.equal(mixedPotTasks[0].cookingWindowKey, mixedPotTasks[1].cookingWindowKey);
  const mixedStart = await api(`/api/kitchen/tables/${mixedPotVisit.sessionId}/start`, {
    body: { action: "START", taskIds: mixedIds, startSource: "MENU" },
  });
  assert.deepEqual(mixedStart.data.taskIds.slice().sort((x, y) => x - y), mixedIds);
  const mixedCooking = await Promise.all(mixedPotTasks.map(task => expectTime(task, null)));
  await save(mixedCooking[0], chosenTime, { expected: 409 });
  await save(mixedCooking[0], chosenTime, {}, mixedCooking);
  const mixedRequest = (await api(`/api/kitchen/tables/${mixedPotVisit.sessionId}/complete`, {
    body: { action: "REQUEST", selectedPotTasks: true, potStatusCompletion: true,
      tasks: mixedCooking.map(task => ({ taskId: task.taskId, status: task.status, changedAtMs: task.changedAtMs })) },
  })).data;
  await delay(3200);
  const mixedFinished = (await api(`/api/kitchen/tables/${mixedPotVisit.sessionId}/complete`, {
    body: { action: "FINALIZE", requestId: mixedRequest.requestId, requestedAtMs: mixedRequest.requestedAtMs },
  })).data;
  assert.ok(["COMPLETED", "ALREADY_COMPLETED"].includes(mixedFinished.outcome));
  for (const task of mixedPotTasks) assert.equal((await row(task)).status, "DONE");

  const addonVisit = await fixture([pot, differentPot, addon, tofu]);
  const addonPots = [addonVisit.tasks[pot.name], addonVisit.tasks[differentPot.name]];
  const addonTask = addonVisit.tasks[addon.name];
  const groupedSimpleAddon = addonVisit.tasks[tofu.name];
  const startWithAddon = await api(`/api/kitchen/tables/${addonVisit.sessionId}/start`, {
    body: { action: "START", taskIds: addonPots.map(task => task.taskId), startSource: "MENU" },
  });
  assert.deepEqual(startWithAddon.data.taskIds.slice().sort((a, b) => a - b),
    [...addonPots, addonTask, groupedSimpleAddon].map(task => task.taskId).sort((a, b) => a - b));
  await api(`/api/kitchen/tables/${addonVisit.sessionId}/start`, {
    body: { action: "UNDO", batchStartId: startWithAddon.data.batchStartId, taskIds: startWithAddon.data.taskIds },
  });
  for (const task of [...addonPots, addonTask, groupedSimpleAddon]) assert.equal((await row(task)).status, "WAITING");
  await api(`/api/kitchen/tables/${addonVisit.sessionId}/start`, {
    body: { action: "START", taskIds: addonPots.map(task => task.taskId), startSource: "MENU" },
  });
  const beforeJoin = await Promise.all(addonPots.map(task => state(task)));
  await save(beforeJoin[0], chosenTime, {}, beforeJoin);
  const latePot = (await fixture([differentPot], addonVisit.sessionId, "COOKING")).tasks[differentPot.name];
  const lateDuringCooking = (await fixture([addon], addonVisit.sessionId, "COOKING")).tasks[addon.name];
  const outsideAddon = (await fixture([addon], addonVisit.sessionId, "WAITING", { outsideBundle: true })).tasks[addon.name];
  assert.equal((await row(lateDuringCooking)).status, "COOKING");
  const representativeAfterJoin = await state(addonPots[0]);
  assert.equal(representativeAfterJoin.startedAtMs, beforeJoin[0].startedAtMs);
  assert.equal(representativeAfterJoin.boilTimeMinutes, chosenTime);
  assert.equal((await state(latePot)).joinedPotTaskId, addonPots[0].taskId);
  const addonCooking = await Promise.all([...addonPots, addonTask, groupedSimpleAddon, latePot, lateDuringCooking].map(task => state(task)));
  assert.ok(addonCooking.every(task => task.status === "COOKING"));
  const addonRequest = (await api(`/api/kitchen/tables/${addonVisit.sessionId}/complete`, {
    body: { action: "REQUEST", selectedPotTasks: true, potStatusCompletion: true,
      tasks: addonCooking.map(task => ({ taskId: task.taskId, status: task.status, changedAtMs: task.changedAtMs })) },
  })).data;
  const lateAfterRequest = await fixture([differentPot], addonVisit.sessionId);
  const lateAddon = (await fixture([addon], addonVisit.sessionId)).tasks[addon.name];
  assert.equal((await row(lateAfterRequest.tasks[differentPot.name])).status, "WAITING");
  assert.equal((await row(lateAddon)).status, "WAITING");
  const afterDone = await fixture([differentPot], addonVisit.sessionId);
  assert.equal((await row(afterDone.tasks[differentPot.name])).status, "WAITING");
  await delay(3200);
  const addonFinished = (await api(`/api/kitchen/tables/${addonVisit.sessionId}/complete`, {
    body: { action: "FINALIZE", requestId: addonRequest.requestId, requestedAtMs: addonRequest.requestedAtMs },
  })).data;
  assert.ok(["COMPLETED", "ALREADY_COMPLETED"].includes(addonFinished.outcome));
  for (const task of [...addonPots, addonTask, groupedSimpleAddon, latePot, lateDuringCooking]) assert.equal((await row(task)).status, "DONE");
  assert.equal((await row(outsideAddon)).status, "WAITING");
  assert.equal((await row(lateAfterRequest.tasks[differentPot.name])).status, "WAITING");
  assert.equal((await row(lateAddon)).status, "WAITING");

  const raceVisit = await fixture([pot]);
  const racePot = raceVisit.tasks[pot.name];
  await act(racePot, "STATUS");
  const raceCooking = await state(racePot);
  const [raceRequest, raceNew] = await Promise.all([
    api(`/api/kitchen/tables/${raceVisit.sessionId}/complete`, { expected: null, cookie: otherCookie,
      body: { action: "REQUEST", selectedPotTasks: true, potStatusCompletion: true,
        tasks: [{ taskId: raceCooking.taskId, status: raceCooking.status, changedAtMs: raceCooking.changedAtMs }] } }),
    fixture([differentPot], raceVisit.sessionId, null),
  ]);
  const raceNewTask = raceNew.tasks[differentPot.name];
  assert.ok([200, 409].includes(raceRequest.status));
  assert.equal((await row(raceNewTask)).status, raceRequest.status === 200 ? "WAITING" : "COOKING");

  const undoVisit = await fixture([pot, differentPot]);
  const undoPots = [undoVisit.tasks[pot.name], undoVisit.tasks[differentPot.name]];
  const undoStart = await api(`/api/kitchen/tables/${undoVisit.sessionId}/start`, {
    body: { action: "START", taskIds: undoPots.map(task => task.taskId), startSource: "MENU" },
  });
  const joinedAfterStart = (await fixture([pot], undoVisit.sessionId, "COOKING")).tasks[pot.name];
  await api(`/api/kitchen/tables/${undoVisit.sessionId}/start`, {
    body: { action: "UNDO", batchStartId: undoStart.data.batchStartId, taskIds: undoStart.data.taskIds },
  });
  for (const task of undoPots) assert.equal((await row(task)).status, "WAITING");
  assert.equal((await row(joinedAfterStart)).status, "COOKING");

  const grouped = await fixture([pot]);
  const groupedSecond = await fixture([pot], grouped.sessionId);
  const group = [grouped.tasks[pot.name], groupedSecond.tasks[pot.name]];
  const batchStart = await api(`/api/kitchen/tables/${grouped.sessionId}/start`, { body: { action: "START" } });
  assert.deepEqual(batchStart.data.taskIds.slice().sort((x, y) => x - y), group.map(task => task.taskId).sort((x, y) => x - y));
  const groupCooking = await Promise.all(group.map(task => expectTime(task, null)));
  assert.ok(groupCooking[0].orderBundleKey, "the fixture requires enabled order bundling");
  assert.equal(groupCooking[0].orderBundleKey, groupCooking[1].orderBundleKey, "both tasks must belong to the same order bundle");
  if (process.env.TDK_KDS_DEBUG_BOIL === "1") {
    const before = (await api("/api/kitchen")).data;
    const ids = group.map(task => task.taskId);
    const persisted = await query("SELECT task_id,order_id,kind,compatibility_key,status,cooking_started_at_ms,changed_at_ms,previous_state FROM kds_tasks WHERE task_id IN (?,?) ORDER BY task_id", ids);
    const request = { action: "SET_BOIL_TIME", expectedStatus: groupCooking[0].status,
      expectedChangedAtMs: groupCooking[0].changedAtMs, postCookTimerMinutes: chosenTime,
      boilTasks: [snapshot(groupCooking[0])] };
    const response = await api(`/api/kitchen/tasks/${groupCooking[0].taskId}`, { body: request, expected: null });
    const after = await query("SELECT task_id,previous_state FROM kds_tasks WHERE task_id IN (?,?) ORDER BY task_id", ids);
    console.log("KDS_BOIL_DIAGNOSTIC", JSON.stringify({ settings: before.orderBundleSettings,
      sessionId: grouped.sessionId, tableId: grouped.tableId, tasks: groupCooking, persisted, request, response, after }));
    assert.equal(response.status, 409, "grouped pot time change must reject a partial task set");
  }
  await save(groupCooking[0], chosenTime, { expected: 409 });
  for (const task of group) await expectTime(task, null);
  await save(groupCooking[0], chosenTime, {}, groupCooking);
  for (const task of group) await expectTime(task, chosenTime);
  const groupRequest = () => api(`/api/kitchen/tables/${grouped.sessionId}/complete`, {
    body: { action: "REQUEST", selectedPotTasks: true, potStatusCompletion: true,
      tasks: groupCooking.map(task => ({ taskId: task.taskId, status: task.status, changedAtMs: task.changedAtMs })) },
  });
  const groupAction = (action, pending, immediate) => api(`/api/kitchen/tables/${grouped.sessionId}/complete`, {
    body: { action, requestId: pending.requestId, requestedAtMs: pending.requestedAtMs, immediate },
  });
  const pendingGroup = (await groupRequest()).data;
  assert.equal(pendingGroup.completionCountdownSeconds, 3);
  const earlyGroup = (await groupAction("FINALIZE", pendingGroup, true)).data;
  assert.equal(earlyGroup.outcome, "COUNTDOWN_PENDING");
  assert.equal(earlyGroup.finalizeAtMs, pendingGroup.requestedAtMs + 3000);
  assert.equal((await groupAction("CANCEL", pendingGroup)).data.cancelled, true);
  assert.equal((await expectTime(group[0], chosenTime)).completionRequestedAtMs, null);

  if (browser) {
    const simpleUiVisit = await fixture([{ ...tuna, qty: 2 }, solo, tofu]);
    const simpleUiPot = simpleUiVisit.tasks[tuna.name];
    const simpleUiAddon = simpleUiVisit.tasks[tofu.name];
    const simpleUiSolo = simpleUiVisit.tasks[solo.name];
    const lateUiPot = await menu("조리중 추가 찌개", "POT", 0, 1);
    const lateUiAddon = await menu("조리중 추가 첨가", "ADDON", 0);
    const mixedUiVisit = await fixture([pot, differentPot, addon]);
    const mixedUiTasks = [mixedUiVisit.tasks[pot.name], mixedUiVisit.tasks[differentPot.name]];
    const mixedUiAddon = mixedUiVisit.tasks[addon.name];
    await withPromotionChrome({ base, cookie: firstCookie }, async ({ navigate, wait, click, evaluate }) => {
      const status = task => `document.querySelector('[data-kds-status-task="${task.taskId}"]')`;
      const center = task => `document.querySelector('[data-kds-menu-task="${task.taskId}"]')`;
      const choice = task => `document.querySelector('[data-kds-boil-choice="${task.taskId}"]')`;
      const time = (task, minutes) => `${center(task)}?.querySelector('[data-kds-boil-time]')?.textContent.trim() === "${minutes}"`;
      const cooking = task => `${status(task)}?.textContent.includes("조리중")`;
      const ready = async () => {
        await wait(`${status(aPot)} && !${status(aPot)}.disabled`, "KDS screen loaded");
        await evaluate(`(() => {
          window.potActions = [];
          window.potResponses = [];
          const original = window.fetch.bind(window);
          window.fetch = (url, init) => {
            if (typeof url === "string" && url.startsWith("/api/kitchen/") && init?.method === "POST") {
              window.potActions.push(JSON.parse(init.body).action);
            }
            return original(url, init).then(response => {
              if (!response.ok && typeof url === "string" && url.startsWith("/api/kitchen/")) {
                response.clone().json().then(data => window.potResponses.push({ url, body: init?.body, status: response.status, data }));
              }
              return response;
            });
          };
        })()`);
      };
      const choose = async (task, minutes) => {
        await click(center(task));
        try { await wait(`!!${choice(task)}`, "boil time choices"); }
        catch (error) {
          console.error("KDS_BOIL_CHOICE_DIAGNOSTIC", JSON.stringify({ task: await state(task),
            responses: await evaluate("window.potResponses") }));
          throw error;
        }
        const option = `[...${choice(task)}.querySelectorAll("button")].find(button => button.textContent.trim() === "${minutes}")`;
        await wait(`!!(${option}) && !(${option}).disabled`, "selected boil option");
        await click(option);
        await wait(`${time(task, minutes)} && !${choice(task)}`, "new boil time visible");
      };
      await navigate("/tdkkds");
      await ready();
      await wait(`${center(simpleUiPot)}?.textContent.includes(${JSON.stringify(tofu.name)}) && !!${status(simpleUiSolo)}`, "tuna and simple tofu share a row while egg stays independent");
      assert.equal(await evaluate(`!!${status(simpleUiAddon)}`), false);
      await click(center(simpleUiPot));
      await wait(cooking(simpleUiPot), "simple tofu representative started");
      assert.equal((await state(simpleUiAddon)).status, "COOKING");
      await wait(`!${status(simpleUiPot)}.disabled`, "simple tofu representative ready for completion");
      await click(status(simpleUiPot));
      try {
        await wait(`${status(simpleUiPot)}?.lastElementChild?.textContent === "완료중"`, "simple tofu representative completion countdown");
      } catch (error) {
        console.error("KDS_SIMPLE_ADDON_DIAGNOSTIC", JSON.stringify({ pot: await state(simpleUiPot),
          addon: await state(simpleUiAddon), responses: await evaluate("window.potResponses") }));
        throw error;
      }
      for (let attempt = 0; attempt < 100 && (await row(simpleUiPot)).status !== "DONE"; attempt++) await delay(100);
      assert.equal((await row(simpleUiPot)).status, "DONE");
      assert.equal((await row(simpleUiAddon)).status, "DONE");
      assert.equal((await row(simpleUiSolo)).status, "WAITING");
      await wait(`${center(mixedUiTasks[0])} && ${center(mixedUiTasks[0])}.textContent.includes(${JSON.stringify(differentPot.name)})`,
        "different stews rendered in one representative row");
      assert.equal(await evaluate(`${center(mixedUiTasks[0])}.textContent.includes(${JSON.stringify(addon.name)})`), true);
      assert.equal(await evaluate(`!!${status(mixedUiTasks[1])}`), false);
      assert.equal(await evaluate(`!!${status(mixedUiAddon)}`), false);
      await click(center(mixedUiTasks[0]));
      await wait(`${cooking(mixedUiTasks[0])}`, "representative grouped start");
      for (const task of [...mixedUiTasks, mixedUiAddon]) assert.equal((await state(task)).status, "COOKING");
      await wait(`!${center(mixedUiTasks[0])}.disabled`, "representative start finished");
      await choose(mixedUiTasks[0], chosenTime);
      const uiLatePot = (await fixture([lateUiPot], mixedUiVisit.sessionId, "COOKING")).tasks[lateUiPot.name];
      const uiLateAddon = (await fixture([lateUiAddon], mixedUiVisit.sessionId, "COOKING")).tasks[lateUiAddon.name];
      await wait(`${center(mixedUiTasks[0])}?.textContent.includes(${JSON.stringify(lateUiPot.name)}) && ${center(mixedUiTasks[0])}?.textContent.includes(${JSON.stringify(lateUiAddon.name)})`, "late orders join the representative row");
      assert.equal(await evaluate(`!!${status(uiLatePot)} || !!${status(uiLateAddon)}`), false);
      await wait(time(mixedUiTasks[0], chosenTime), "representative time preserved after joining");
      await evaluate("window.potActions = []");
      await click(status(aPot));
      await wait(`${time(aPot, defaultTime)} && ${cooking(aPot)}`, "status start displays default time");
      assert.equal(await evaluate(`!!${center(aPot)}.style.backgroundColor`), true);
      await wait(`!${center(bPot)}.disabled`, "previous start request finished");
      await click(center(bPot));
      await wait(`${time(bPot, defaultTime)} && ${cooking(bPot)}`, "menu start displays default time");
      await wait(`!${center(aPot)}.disabled`, "previous start request finished");
      await choose(aPot, chosenTime);
      assert.equal(await evaluate('window.potActions.filter(a => a === "SET_BOIL_TIME").length'), 1);
      assert.equal(await evaluate('window.potActions.filter(a => a.includes("COMPLETION")).length'), 0);
      await expectTime(aPot, chosenTime);
      await wait(time(bPot, defaultTime), "unrelated pot retains default");
      assert.equal((await row(aDifferent)).status, "WAITING");

      await evaluate("location.reload()");
      await wait("!window.potActions && document.readyState === 'complete'", "reload KDS");
      await ready();
      await wait(time(aPot, chosenTime), "saved selection survives reload");
      await save(await expectTime(aPot, chosenTime), alternateTime, { cookie: otherCookie });
      await wait(time(aPot, alternateTime), "second device edit appears on poll");

      await click(center(aPot));
      await wait(`!!${choice(aPot)}`, "picker opened before status tap");
      await click(status(aPot));
      await wait(`!${choice(aPot)} && ${status(aPot)}?.textContent.startsWith("3") && ${status(aPot)}?.lastElementChild?.textContent === "완료중"`, "status closes picker and shows countdown");
      await click(status(aPot));
      await wait(`${cooking(aPot)} && ${time(aPot, alternateTime)}`, "cancel retains selected time");
      await delay(3150);
      assert.equal(await evaluate('window.potActions.filter(a => a === "FINALIZE_COMPLETION").length'), 0);
      await expectTime(aPot, alternateTime);

      // The grouped row retains the same controls and cancels the shared request.
      const representative = group[0];
      await wait(time(representative, chosenTime), "group time is displayed after table start");
      await choose(representative, alternateTime);
      for (const task of group) await expectTime(task, alternateTime);
      await wait(`!${status(representative)}.disabled`, "group editor save finished");
      await click(status(representative));
      await wait(`${status(representative)}?.textContent.startsWith("3") && !${choice(representative)} && !${status(representative)}.disabled`, "group countdown can be cancelled");
      await click(status(representative));
      await wait(`${cooking(representative)} && ${time(representative, alternateTime)}`, "group cancel retains selection");
      await wait(`!${status(aPot)}.disabled`, "group cancel finished");
      await click(status(aPot));
      await wait(`${status(aPot)}?.textContent.startsWith("3") && !${choice(aPot)}`, "second completion attempt");
      await wait('window.potActions.includes("FINALIZE_COMPLETION")', "Chrome sent finalization after countdown");
      await wait(`!${status(aPot)} || ${status(aPot)}.textContent.includes("조리완료")`, "completion view");
      for (let attempt = 0; attempt < 50 && (await row(aPot)).status !== "DONE"; attempt++) await delay(100);
      assert.equal((await row(aPot)).status, "DONE");
    });
    console.log("PASS Chrome pot controls: defaults, options, persistence, cross-device polling, cancel, completion, grouped row");
  } else {
    await act(aPot, "STATUS");
    await act(bPot, "MENU");
    await save(await expectTime(aPot, null), alternateTime);
    const current = await expectTime(aPot, alternateTime);
    const pending = (await request(current)).data;
    assert.equal(pending.completionCountdownSeconds, 3);
    await act(current, "FINALIZE_COMPLETION", { expectedRequestAtMs: pending.requestedAtMs, immediate: true }).then(result => assert.equal(result.data.completed, false));
    assert.equal((await cancel(current, pending.requestedAtMs)).data.cancelled, true);
    await expectTime(aPot, alternateTime);
    const second = (await request(current)).data;
    await delay(3050);
    await act(current, "FINALIZE_COMPLETION", { expectedRequestAtMs: second.requestedAtMs }).then(result => assert.equal(result.data.completed, true));
  }
  const completed = await state(aPot);
  assert.equal(completed.status, "DONE");
  assert.equal(completed.postCookTimerMinutes, alternateTime);
  assert.ok(completed.postCookTimerStartedAtMs >= completed.completedAtMs);
  await save({ ...completed, status: "COOKING" }, chosenTime, { expected: 409 });
  await expectTime(bPot, null);
  assert.equal((await row(a.tasks[solo.name])).status, "WAITING");
  const bCooking = await state(bPot);
  const updates = await Promise.all([
    save(bCooking, chosenTime, { expected: null }),
    save(bCooking, alternateTime, { expected: null, cookie: otherCookie }),
  ]);
  assert.deepEqual(updates.map(result => result.status).sort(), [200, 409]);
  const latest = await state(bPot);
  const [editRace, completionRace] = await Promise.all([
    save(latest, defaultTime, { expected: null, cookie: otherCookie }),
    request(latest, { expected: null }),
  ]);
  assert.equal(completionRace.status, 200);
  assert.ok([200, 409].includes(editRace.status));
  const recorded = await state(bPot);
  assert.equal(recorded.pendingPostCookTimerMinutes, editRace.status === 200 ? defaultTime : latest.boilTimeMinutes);
  assert.equal((await cancel(recorded, completionRace.data.requestedAtMs)).data.cancelled, true);

  const cancelled = await fixture([pot]);
  await act(cancelled.tasks[pot.name], "STATUS");
  const cancelSnapshot = await state(cancelled.tasks[pot.name]);
  await cancelItem(cancelled);
  await save(cancelSnapshot, chosenTime, { expected: 409 });
  const ended = await fixture([pot]);
  await act(ended.tasks[pot.name], "STATUS");
  const endSnapshot = await state(ended.tasks[pot.name]);
  await closeVisit(ended);
  await save(endSnapshot, chosenTime, { expected: 409 });

  const finalGroup = (await groupRequest()).data;
  await delay(3050);
  assert.equal((await groupAction("FINALIZE", finalGroup)).data.completed, 2);
  for (const task of group) {
    const done = await state(task);
    assert.equal(done.status, "DONE");
    assert.equal(done.postCookTimerMinutes, browser ? alternateTime : chosenTime);
  }
  console.log("PASS pot HTTP/DB: row scope, configured times, persistence, cancellation, two writers, concurrent completion, and cancelled/closed/DONE guards");
}
