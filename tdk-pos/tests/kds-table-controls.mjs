import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

export async function verifyTableControls({ base, api, act, menu, fixture, state, row, closeVisit, cancelItem, otherCookie, firstCookie, openOrderReaders, browser }) {
  const { defaultBoilTimeMinutes: defaultTime, boilTimeOptions } = (await api("/api/kitchen")).data.cookingSettings;
  const chosenTime = boilTimeOptions.find(minutes => minutes !== defaultTime);
  const pot = await menu("테이블 찌개", "POT", 0, 1);
  const solo = await menu("테이블 독립조리", "SOLO", 0);
  const addon = await menu("테이블 찌개첨가", "ADDON", 1);
  const snapshot = task => ({ taskId: task.taskId, changedAtMs: task.changedAtMs });
  const start = (sessionId, tasks, options = {}) => api(`/api/kitchen/tables/${sessionId}/start`, {
    body: { action: "START_VISIBLE", waiting: tasks.map(snapshot) }, ...options,
  });
  const request = (task, options = {}) => act(task, "REQUEST_COMPLETION", {
    tableMenu: true, completionInputButton: "STATUS", ...options,
  });
  const finish = (task, requestedAtMs, immediate) => act(task, "FINALIZE_COMPLETION", { expectedRequestAtMs: requestedAtMs, immediate });
  const check = async (task, status) => assert.equal((await row(task)).status, status);

  const all = await fixture([pot, solo, addon]);
  const [aPot, aSolo, aAddon] = [pot, solo, addon].map(menu => all.tasks[menu.name]);
  const extra = await fixture([solo], all.sessionId);
  const unseen = extra.tasks[solo.name];
  const other = await fixture([solo]);
  const remote = other.tasks[solo.name];
  const readOrders = await openOrderReaders(all);
  const before = await readOrders();
  assert.deepEqual(before.pos.map(task => task.status), ["WAITING", "WAITING", "WAITING"]);
  assert.deepEqual(before.qr.map(item => item.stage), ["WAITING", "WAITING", "WAITING"]);
  await start(all.sessionId, [aPot], { cookie: null, expected: 401 });
  await start(all.sessionId, [aPot, aPot], { expected: 400 });
  const started = (await start(all.sessionId, [aPot, aSolo, aAddon, remote])).data;
  assert.deepEqual(new Set(started.taskIds), new Set([aPot.taskId, aSolo.taskId, aAddon.taskId]));
  await check(aAddon, "COOKING");
  for (const task of [unseen, remote]) await check(task, "WAITING");
  assert.equal((await start(all.sessionId, [aPot, aSolo], { cookie: otherCookie })).data.taskCount, 0);
  const cookingPot = await state(aPot);
  const cookingSolo = await state(aSolo);
  await request(cookingSolo, { cookie: null, expected: 401 });
  await request(unseen, { expected: 409 });
  await act(cookingPot, "SET_BOIL_TIME", { postCookTimerMinutes: chosenTime, boilTasks: [{ ...snapshot(cookingPot), boilTimeMinutes: null }] });
  const competitors = await Promise.all([
    request(cookingSolo, { expected: null }), request(cookingSolo, { cookie: otherCookie, expected: null }),
  ]);
  assert.deepEqual(competitors.map(result => result.status).sort(), [200, 409]);
  const soloRequest = competitors.find(result => result.status === 200).data;
  const potRequest = (await request(await state(aPot))).data;
  assert.equal(soloRequest.completionCountdownSeconds, 3);
  assert.equal(potRequest.completionCountdownSeconds, 3);
  assert.equal((await finish(cookingSolo, soloRequest.requestedAtMs, true)).data.completed, false);
  assert.equal((await act(cookingSolo, "CANCEL_COMPLETION", { expectedRequestAtMs: soloRequest.requestedAtMs, cookie: otherCookie })).data.cancelled, true);
  assert.equal((await state(aPot)).completionRequestedAtMs, potRequest.requestedAtMs);
  await delay(3100);
  const finalized = await Promise.all([firstCookie, otherCookie].map(cookie => act(cookingPot, "FINALIZE_COMPLETION", {
    cookie, expectedRequestAtMs: potRequest.requestedAtMs,
  })));
  assert.ok(finalized.every(result => result.data.completed));
  await check(aPot, "DONE");
  assert.equal((await state(aPot)).postCookTimerMinutes, chosenTime);
  await check(aSolo, "COOKING");
  const after = await readOrders();
  assert.deepEqual(after.pos.map(task => task.status).sort(), ["COOKING", "DONE", "DONE"]);
  assert.deepEqual(after.qr.map(item => item.stage).sort(), ["COOKING", "DONE", "DONE"]);
  assert.equal(after.qr.find(item => item.menuId === pot.id).postCookTimerMinutes, chosenTime);
  assert.deepEqual(after.hos, before.hos);
  assert.deepEqual(after.qrOrder, before.qrOrder);
  const cookingFields = new Set(["stage", "postCookTimerMinutes", "postCookTimerStartedAtMs"]);
  const withoutCooking = item => Object.fromEntries(Object.entries(item).filter(([field]) => !cookingFields.has(field)));
  assert.deepEqual(after.qr.map(withoutCooking), before.qr.map(withoutCooking));

  const grouped = await fixture([pot]);
  const groupedExtra = await fixture([pot], grouped.sessionId);
  const group = [grouped.tasks[pot.name], groupedExtra.tasks[pot.name]];
  assert.equal((await start(grouped.sessionId, [group[0]])).data.taskCount, 0);
  const groupStarted = (await start(grouped.sessionId, group)).data;
  assert.deepEqual(new Set(groupStarted.taskIds), new Set(group.map(task => task.taskId)));
  await request(await state(group[0]), { expected: 409 });

  const canceled = await fixture([solo]);
  const canceledTask = canceled.tasks[solo.name];
  await cancelItem(canceled);
  assert.equal((await start(canceled.sessionId, [canceledTask])).data.taskCount, 0);
  const closed = await fixture([solo]);
  await start(closed.sessionId, [closed.tasks[solo.name]]);
  const closedTask = await state(closed.tasks[solo.name]);
  const pendingClosed = (await request(closedTask)).data;
  await closeVisit(closed);
  await request(closedTask, { expected: 409 });
  // Creating another fixture calls GET /api/kitchen, which can finalize expired
  // task requests. Prepare it before the cancellation race's countdown starts.
  const canceledWhilePending = await fixture([solo]);
  const pendingTask = canceledWhilePending.tasks[solo.name];
  await start(canceledWhilePending.sessionId, [pendingTask]);
  const pendingCooking = await state(pendingTask);
  const pending = (await request(pendingCooking)).data;
  await delay(3100);
  const completionAfterCancel = await cancelItem(canceledWhilePending, () => finish(pendingCooking, pending.requestedAtMs));
  assert.equal(completionAfterCancel.data.completed, false);
  assert.equal((await finish(closedTask, pendingClosed.requestedAtMs)).data.completed, false);
  await check(pendingTask, "COOKING");
  await check(closedTask, "COOKING");
  console.log("PASS table API/DB: selected versions, authorization, same-pot atomicity, independent cancellation, stored time, two KDS sessions, cancelled/closed orders and POS/HOS/QR views");

  if (!browser) return;
  const allWaiting = await fixture([pot, solo]);
  const waitingPot = allWaiting.tasks[pot.name];
  const waitingSolo = allWaiting.tasks[solo.name];
  const waitingAddon = (await fixture([addon], allWaiting.sessionId, "WAITING", { outsideBundle: true, outsideBundleMinutes: 8 })).tasks[addon.name];
  const mixed = await fixture([pot, solo]);
  const mixedPot = mixed.tasks[pot.name];
  const mixedSolo = mixed.tasks[solo.name];
  const mixedAddon = (await fixture([addon], mixed.sessionId, "WAITING", { outsideBundle: true, outsideBundleMinutes: 8 })).tasks[addon.name];
  await start(mixed.sessionId, [mixedPot]);
  const mixCooking = await state(mixedPot);
  await act(mixCooking, "SET_BOIL_TIME", { postCookTimerMinutes: chosenTime, boilTasks: [{ ...snapshot(mixCooking), boilTimeMinutes: null }] });
  const addonOnly = await fixture([addon]);
  const onlyAddon = addonOnly.tasks[addon.name];
  const secondKindOfPot = await menu("별도 냄비", "POT", 0, 1);
  const anotherPot = await fixture([secondKindOfPot], mixed.sessionId, "WAITING", { outsideBundle: true });
  const otherPot = anotherPot.tasks[secondKindOfPot.name];
  const twoPots = await fixture([pot, solo]);
  const secondPot = await fixture([pot], twoPots.sessionId);
  const potRow = twoPots.tasks[pot.name];
  const potSibling = secondPot.tasks[pot.name];
  const otherRow = twoPots.tasks[solo.name];
  await start(twoPots.sessionId, [potRow, potSibling, otherRow]);
  const groupCooking = await Promise.all([state(potRow), state(potSibling)]);
  await act(groupCooking[0], "SET_BOIL_TIME", { postCookTimerMinutes: chosenTime,
    boilTasks: groupCooking.map(task => ({ ...snapshot(task), boilTimeMinutes: null })) });

  await withPromotionChrome({ base, cookie: firstCookie }, async ({ navigate, wait, click, evaluate }) => {
    const find = (attribute, id) => `document.querySelector('[data-kds-${attribute}="${id}"]')`;
    const status = task => find("status-task", task.taskId);
    const center = task => find("menu-task", task.taskId);
    const table = visit => find("table-session", visit.sessionId);
    const hasText = (task, label) => `${status(task)}?.textContent.includes("${label}")`;
    const countDown = task => `["1","2","3"].includes(${status(task)}?.firstElementChild?.textContent) && ${hasText(task, "완료")} && !${status(task)}.disabled`;
    const time = (task, minutes) => `${center(task)}?.querySelector('[data-kds-boil-time]')?.textContent.trim() === "${minutes}"`;
    const noPicker = task => `!${find("boil-choice", task.taskId)}`;
    const logCount = (task, action) => `window.tableActions.filter(entry => entry.url.endsWith("tasks/${task.taskId}") && entry.action === "${action}").length`;
    const ready = async () => {
      await wait(`!!${table(addonOnly)}`, "KDS table buttons ready");
      await evaluate(`(() => {
        window.tableActions = [];
        const original = window.fetch.bind(window);
        window.fetch = (url, init) => {
          if (typeof url === "string" && url.startsWith("/api/kitchen/") && init?.method === "POST") {
            const action = JSON.parse(init.body);
            window.tableActions.push({ url, ...action });
            if (action.action === "REQUEST_COMPLETION" && window.failCompletionFor && url.endsWith("/" + window.failCompletionFor)) {
              window.failCompletionFor = null;
              return Promise.resolve(new Response(JSON.stringify({ success: false, message: "test completion failure" }),
                { status: 503, headers: { "Content-Type": "application/json" } }));
            }
          }
          return original(url, init);
        };
      })()`);
    };
    const done = async task => {
      try {
        await wait(`!${status(task)} || (${hasText(task, "조리완료")} && ${status(task)}.disabled)`, "finished task leaves preparing work");
      } catch (error) {
        console.error("KDS_TABLE_COMPLETION_DIAGNOSTIC", JSON.stringify({ taskId: task.taskId,
          task: await row(task), current: await state(task), actions: await evaluate("window.tableActions") }));
        throw error;
      }
      for (let attempt = 0; attempt < 10 && (await row(task)).status !== "DONE"; attempt++) await delay(100);
      await check(task, "DONE");
    };

    await navigate("/tdkkds");
    await ready();
    await click(table(allWaiting));
    await wait(`${hasText(waitingPot, "조리중")} && ${hasText(waitingSolo, "조리중")} && ${countDown(waitingAddon)} && ${time(waitingPot, defaultTime)}`, "waiting menus start in parallel");
    assert.equal(await evaluate(logCount(waitingAddon, "ADDON_COMPLETE")), 0);
    await done(waitingAddon);
    await check(waitingPot, "COOKING");
    await check(waitingSolo, "COOKING");

    await click(table(allWaiting));
    await wait(`${countDown(waitingPot)} && ${countDown(waitingSolo)} && ${noPicker(waitingPot)}`, "cooking menus have independent countdowns");
    await click(status(waitingSolo));
    await wait(hasText(waitingSolo, "조리중"), "independent row cancels");
    await done(waitingPot);
    await check(waitingSolo, "COOKING");
    assert.equal((await state(waitingPot)).postCookTimerMinutes, defaultTime);
    assert.equal(await evaluate(logCount(waitingSolo, "FINALIZE_COMPLETION")), 0);

    await click(table(mixed));
    await wait(`${countDown(mixedPot)} && ${countDown(mixedAddon)} && ${hasText(mixedSolo, "조리중")} && ${time(mixedPot, chosenTime)} && ${time(otherPot, defaultTime)} && ${noPicker(mixedPot)}`, "mixed visit advances according to each current state without changing another pot");
    await click(status(mixedAddon));
    await wait(hasText(mixedAddon, "대기중"), "add-on row cancels");
    await done(mixedPot);
    await check(mixedAddon, "WAITING");
    assert.equal(await evaluate(logCount(mixedAddon, "ADDON_COMPLETE")), 0);
    assert.equal((await state(mixedPot)).postCookTimerMinutes, chosenTime);
    await click(table(mixed));
    await wait(`${countDown(mixedSolo)} && ${countDown(mixedAddon)} && ${countDown(otherPot)}`, "only remaining menus are processed on retry");
    await Promise.all([done(mixedSolo), done(mixedAddon), done(otherPot)]);

    await click(table(addonOnly));
    await wait(countDown(onlyAddon), "add-on-only table starts countdown");
    await evaluate(`${table(addonOnly)}.click(); ${table(addonOnly)}.click();`);
    await delay(500);
    await click(table(addonOnly));
    await wait(countDown(onlyAddon), "repeated table click preserves countdown");
    await evaluate("location.reload()");
    await wait("!window.tableActions && document.readyState === 'complete'", "reload clears local countdown");
    await ready();
    await delay(3100);
    await check(onlyAddon, "WAITING");
    await click(table(addonOnly));
    await done(onlyAddon);
    assert.equal(await evaluate(logCount(onlyAddon, "ADDON_COMPLETE")), 1);

    assert.equal(await evaluate(`!!${status(potSibling)}`), false);
    await click(table(twoPots));
    await wait(`${countDown(potRow)} && ${countDown(otherRow)}`, "one completion request for the combined pot");
    await click(status(potRow));
    await wait(hasText(potRow, "조리중"), "combined pot countdown cancelled independently");
    await done(otherRow);
    for (const task of [potRow, potSibling]) await check(task, "COOKING");
    const groupRequests = `window.tableActions.filter(entry => entry.url.endsWith("tables/${twoPots.sessionId}/complete") && entry.action === "REQUEST")`;
    assert.equal(await evaluate(`${groupRequests}.length`), 1);
    assert.deepEqual(await evaluate(`${groupRequests}[0].tasks.map(task => task.taskId).sort((a,b) => a-b)`), [potRow.taskId, potSibling.taskId].sort((a,b) => a-b));
    await click(table(twoPots));
    await wait(`${countDown(potRow)} && ${time(potRow, chosenTime)}`, "group retry preserves its selected time");
    await done(potRow);
    await check(potSibling, "DONE");
    for (const task of [potRow, potSibling]) assert.equal((await state(task)).postCookTimerMinutes, chosenTime);

    const extraSolo = await fixture([solo]);
    const testSolo = extraSolo.tasks[solo.name];
    await start(extraSolo.sessionId, [testSolo], { cookie: otherCookie });
    await wait(`${hasText(testSolo, "조리중")} && !!${table(extraSolo)}`, "new order and second KDS start appear on poll");
    await evaluate(`window.failCompletionFor = ${testSolo.taskId}`);
    await click(table(extraSolo));
    await wait(`${logCount(testSolo, "REQUEST_COMPLETION")} === 1 && ${hasText(testSolo, "조리중")}`, "failed completion returns to authoritative cooking state");
    assert.equal((await state(testSolo)).completionRequestedAtMs, null);
    await delay(350);
    await evaluate(`${table(extraSolo)}.click(); ${status(testSolo)}.click();`);
    await wait(`${logCount(testSolo, "CANCEL_COMPLETION")} === 1 && ${hasText(testSolo, "조리중")}`, "concurrent status tap cancels exactly one table request");
    let testCooking = await state(testSolo);
    for (let attempt = 0; attempt < 10 && testCooking.completionRequestedAtMs !== null; attempt++) {
      await delay(100);
      testCooking = await state(testSolo);
    }
    assert.equal(testCooking.completionRequestedAtMs, null);
    const secondDevice = (await request(testCooking, { cookie: otherCookie })).data;
    await wait(countDown(testSolo), "second device countdown appears on poll");
    await delay(Math.max(0, secondDevice.requestedAtMs + 3050 - Date.now()));
    await act(testCooking, "FINALIZE_COMPLETION", { cookie: otherCookie, expectedRequestAtMs: secondDevice.requestedAtMs });
    await done(testSolo);
  });
  console.log("PASS Chrome table controls: waiting, cooking, mixed and add-on-only tables, time preservation, independent cancellation, repeat clicks, reload and bundled pot");
}
