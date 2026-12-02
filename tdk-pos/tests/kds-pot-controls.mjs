import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

export async function verifyPotControls({ base, api, act, menu, fixture, state, row, closeVisit, cancelItem, otherCookie, firstCookie, browser }) {
  const settings = (await api("/api/kitchen")).data.cookingSettings;
  const defaultTime = settings.defaultBoilTimeMinutes;
  const [chosenTime, alternateTime] = settings.boilTimeOptions.filter(minutes => minutes !== defaultTime);
  const pot = await menu("매우 긴 이름의 흑돼지김치찌개", "POT", 0, 1);
  const differentPot = await menu("목살김치찌개", "POT", 0, 1);
  const solo = await menu("독립 계란말이", "SOLO", 0);
  const a = await fixture([pot, differentPot, solo]);
  const b = await fixture([{ ...pot, qty: 2 }]);
  const aPot = a.tasks[pot.name];
  const aDifferent = a.tasks[differentPot.name];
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

  const grouped = await fixture([pot]);
  const groupedSecond = await fixture([pot], grouped.sessionId);
  const group = [grouped.tasks[pot.name], groupedSecond.tasks[pot.name]];
  const batchStart = await api(`/api/kitchen/tables/${grouped.sessionId}/start`, { body: { action: "START" } });
  assert.deepEqual(batchStart.data.taskIds.slice().sort((x, y) => x - y), group.map(task => task.taskId).sort((x, y) => x - y));
  const groupCooking = await Promise.all(group.map(task => expectTime(task, null)));
  await save(groupCooking[0], chosenTime, { expected: 409 });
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
          const original = window.fetch.bind(window);
          window.fetch = (url, init) => {
            if (typeof url === "string" && url.startsWith("/api/kitchen/") && init?.method === "POST") {
              window.potActions.push(JSON.parse(init.body).action);
            }
            return original(url, init);
          };
        })()`);
      };
      const choose = async (task, minutes) => {
        await click(center(task));
        await wait(`!!${choice(task)}`, "boil time choices");
        const option = `[...${choice(task)}.querySelectorAll("button")].find(button => button.textContent.trim() === "${minutes}")`;
        await wait(`!!(${option}) && !(${option}).disabled`, "selected boil option");
        await click(option);
        await wait(`${time(task, minutes)} && !${choice(task)}`, "new boil time visible");
      };
      await navigate("/tdkkds");
      await ready();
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
      await wait(`!${choice(aPot)} && ${status(aPot)}?.textContent.startsWith("3") && ${status(aPot)}?.textContent.includes("조리완료")`, "status closes picker and shows countdown");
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
