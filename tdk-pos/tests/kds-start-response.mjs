import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

export async function verifyStartResponse({ base, api, menu, fixture, state, row, query, firstCookie }) {
  const solo = await menu("시작응답 일반메뉴", "SOLO", 0);
  const pot = await menu("시작응답 대표찌개", "POT", 0);
  const addon = await menu("시작응답 독립첨가", "ADDON", 0);
  // Keep a separate durable ADDON task; display linking still follows the existing order/window policy.
  await query("UPDATE menus SET kds_group_key=? WHERE menu_id=?", [`b03-addon-${addon.id}`, addon.id]);
  const simple = await fixture([solo]);
  const failed = await fixture([solo]);
  const rapid = await fixture([solo]);
  const grouped = await fixture([pot, addon, solo]);
  const sibling = await fixture([pot], grouped.sessionId);
  const outside = await fixture([addon], grouped.sessionId, "WAITING", { outsideBundle: true, outsideBundleMinutes: 8 });
  const one = simple.tasks[solo.name], failureTask = failed.tasks[solo.name], rapidTask = rapid.tasks[solo.name];
  const representative = grouped.tasks[pot.name], linked = grouped.tasks[addon.name], secondPot = sibling.tasks[pot.name];
  const independentSolo = grouped.tasks[solo.name], independentAddon = outside.tasks[addon.name];
  const menuButton = task => `document.querySelector('[data-kds-menu-task="${task.taskId}"]')`;
  const statusButton = task => `document.querySelector('[data-kds-status-task="${task.taskId}"]')`;
  const hasStatus = (task, label) => `${statusButton(task)}?.textContent.includes(${JSON.stringify(label)})`;
  const install = `(() => {
    window.startRequests = []; window.startResponses = [];
    const original = window.fetch.bind(window);
    window.fetch = async (url, init) => {
      const path = typeof url === 'string' ? url : url.url;
      if (!path.startsWith('/api/kitchen/') || init?.method !== 'POST') return original(url, init);
      const body = JSON.parse(init.body);
      window.startRequests.push({path, body});
      if (window.failStartId && path.endsWith('/' + window.failStartId)) {
        window.failStartId = null;
        return Response.json({success:false,message:'B03 isolated start failure'}, {status:503});
      }
      const response = await original(url, init);
      if (window.delayStartPath === path && (body.expectedStatus === 'WAITING' || body.action === 'START')) {
        window.delayStartPath = null;
        await new Promise(resolve => setTimeout(resolve, 900));
      }
      window.startResponses.push({path, body:await response.clone().json()});
      return response;
    };
  })()`;
  await withPromotionChrome({ base, cookie: firstCookie }, async ({ navigate, wait, click, evaluate, screenshot }) => {
    const press = async expression => {
      await wait('!!(' + expression + ') && !(' + expression + ').disabled', 'requested button enabled');
      await click(expression);
    };
    const open = async () => {
      await navigate("/tdkkds");
      await wait(`!!${statusButton(one)} && !${menuButton(one)}.disabled`, "isolated waiting menu loaded");
      await evaluate(install);
    };
    const assertDb = async (task, expected) => {
      for (let attempt = 0; attempt < 50; attempt++) {
        if ((await row(task)).status === expected) return;
        await delay(100);
      }
      assert.equal((await row(task)).status, expected);
    };
    const requests = task => `window.startRequests.filter(entry=>entry.path.endsWith('/tasks/${task.taskId}'))`;
    const waitSettled = task => wait(`${hasStatus(task, "조리중")} && !${menuButton(task)}.disabled &&
      window.startResponses.some(entry=>entry.path.endsWith('/tasks/${task.taskId}') ||
        (entry.path.endsWith('/tables/${task.sessionId}/start') && entry.body.taskIds?.includes(${task.taskId})))`,
    "server start response received and controls released");
    await open();

    await evaluate(`window.delayStartPath='/api/kitchen/tasks/${one.taskId}'`);
    await press(menuButton(one));
    await wait(hasStatus(one, "조리중"), "ordinary optimistic cooking paint");
    await wait(`window.startResponses.some(entry=>entry.path.endsWith('/tasks/${one.taskId}'))`, "ordinary server response received");
    await waitSettled(one);
    await assertDb(one, "COOKING");
    const current = await state(one);
    const response = await evaluate(`window.startResponses.find(entry=>entry.path.endsWith('/tasks/${one.taskId}')).body`);
    assert.equal(current.changedAtMs, response.changedAtMs);
    assert.equal(current.startedAtMs, response.startedAtMs);
    assert.equal((await evaluate(requests(one))).length, 1);
    await assertDb(failureTask, "WAITING");
    console.log("PASS Chrome ordinary MENU start, optimistic paint, server timestamps and unrelated menu isolation");

    await evaluate(`window.failStartId=${failureTask.taskId}`);
    await press(statusButton(failureTask));
    await wait(`document.body.innerText.includes('B03 isolated start failure') && ${hasStatus(failureTask, "대기중")}`, "failed STATUS start rolls back");
    await assertDb(failureTask, "WAITING");
    assert.equal((await evaluate(requests(failureTask))).length, 1);
    await press(statusButton(failureTask));
    await waitSettled(failureTask);
    await assertDb(failureTask, "COOKING");
    console.log("PASS Chrome STATUS failure rollback, error message and successful retry");

    await evaluate(`window.delayStartPath='/api/kitchen/tasks/${rapidTask.taskId}'`);
    await press(menuButton(rapidTask));
    await wait(hasStatus(rapidTask, "조리중"), "rapid start optimistic paint");
    await press(menuButton(rapidTask));
    await wait(`${requests(rapidTask)}.length === 2 &&
      window.startResponses.filter(entry=>entry.path.endsWith('/tasks/${rapidTask.taskId}')).length === 2`,
    "both rapid start and queued undo responses received");
    await wait(hasStatus(rapidTask, "대기중"), "same-button queued undo restores waiting");
    await assertDb(rapidTask, "WAITING");
    const rapidRequests = await evaluate(requests(rapidTask));
    assert.deepEqual(rapidRequests.map(entry => entry.body.expectedStatus), ["WAITING", "COOKING"]);
    console.log("PASS Chrome rapid same-menu click sends one start followed by the existing undo");

    await evaluate(`window.delayStartPath='/api/kitchen/tables/${grouped.sessionId}/start'`);
    await press(menuButton(representative));
    await wait(hasStatus(representative, "조리중"), "grouped pot optimistic paint");
    await press(menuButton(representative));
    await wait(`window.startResponses.some(entry=>entry.path.endsWith('/tables/${grouped.sessionId}/start'))`, "grouped server response");
    await waitSettled(representative);
    for (const task of [representative, secondPot, linked]) await assertDb(task, "COOKING");
    for (const task of [independentSolo, independentAddon]) await assertDb(task, "WAITING");
    const tableRequests = await evaluate(`window.startRequests.filter(entry=>entry.path.endsWith('/tables/${grouped.sessionId}/start'))`);
    assert.equal(tableRequests.length, 1);
    assert.equal(tableRequests[0].body.action, "START");
    const groupedResponse = await evaluate(`window.startResponses.find(entry=>entry.path.endsWith('/tables/${grouped.sessionId}/start')).body`);
    assert.deepEqual([...groupedResponse.taskIds].sort((a,b)=>a-b), [representative.taskId,secondPot.taskId,linked.taskId].sort((a,b)=>a-b));
    for (const task of [representative, secondPot, linked]) assert.equal((await state(task)).startedAtMs, groupedResponse.startedAtMs);
    console.log("PASS Chrome grouped pot MENU start, linked ADDON, batch response IDs, timestamps and duplicate suppression");

    await press(statusButton(independentSolo));
    await waitSettled(independentSolo);
    await assertDb(independentSolo, "COOKING");
    await press(statusButton(independentAddon));
    await wait(hasStatus(independentAddon, "완료중"), "independent ADDON retains three-second completion policy");
    await press(statusButton(independentAddon));
    await wait(hasStatus(independentAddon, "대기중"), "ADDON countdown cancellation");
    await assertDb(independentAddon, "WAITING");
    assert.equal((await evaluate(requests(independentAddon))).length, 0);
    console.log("PASS Chrome independent SOLO start and independent ADDON countdown/cancel without a new start policy");
    await screenshot(".codex-backups/kds-b03-start-response.png");

    const tab = name => `[...document.querySelectorAll('button[aria-pressed]')].find(button=>button.textContent.trim().startsWith('${name} '))`;
    await press(tab("매장"));
    await wait(hasStatus(one, "조리중"), "store tab retains started state");
    await press(tab("주방"));
    await wait(hasStatus(one, "조리중"), "kitchen tab retains started state");
    await open();
    await wait(hasStatus(one, "조리중"), "reload retains ordinary cooking state");
    await wait(hasStatus(representative, "조리중"), "reload retains grouped cooking state");
    console.log("PASS Chrome kitchen/store switching and reload preserve authoritative cooking states");

    await query("UPDATE system_settings SET setting_value='0' WHERE setting_key='kds_order_bundle_enabled'");
    const off = await fixture([pot, addon]);
    const offSecond = await fixture([pot], off.sessionId);
    const offPot = off.tasks[pot.name], offAddon = off.tasks[addon.name], offOther = offSecond.tasks[pot.name];
    await wait(`!!${statusButton(offPot)} && !!${statusButton(offOther)}`, "bundle OFF keeps different-order pots separate");
    await press(statusButton(offPot));
    await waitSettled(offPot);
    await assertDb(offPot, "COOKING");
    await assertDb(offAddon, "COOKING");
    await assertDb(offOther, "WAITING");
    const offTasks = (await api("/api/kitchen")).data.tasks;
    assert.equal(offTasks.find(task => task.taskId === offAddon.taskId).status, "COOKING");
    assert.ok(await evaluate(`${menuButton(offPot)}.textContent.includes(${JSON.stringify(addon.name)})`));
    assert.equal(offTasks.find(task => task.taskId === offOther.taskId).status, "WAITING");
    console.log("PASS Chrome bundle OFF preserves same-order ADDON link and leaves the other-order pot waiting");
  });
  await delay(100);
}
