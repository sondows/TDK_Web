import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

export async function verifyRealTofu({ base, api, menu, fixture, state, row, query, firstCookie, browser }) {
  const saury = await menu("꽁치김치찌개", "POT", 0, 1);
  const tuna = await menu("참치김치찌개", "POT", 0, 1);
  const tofu = await menu("두부추가 (150g)", "ADDON", 1);
  const egg = await menu("계란말이", "SOLO", 0);
  await query("UPDATE menus SET kds_group_key='STEW' WHERE menu_id IN (?,?)", [saury.id, tuna.id]);
  await query("UPDATE system_settings SET setting_value='0' WHERE setting_key='kds_order_bundle_enabled'");
  const offVisit = await fixture([saury, tuna, tofu, egg], undefined, "WAITING", { expectedTaskCount: 3 });
  const offPot = offVisit.tasks[saury.name];
  const offTofu = offVisit.tasks[tofu.name];
  assert.equal(offPot.taskId, offVisit.tasks[tuna.name].taskId);
  assert.equal(offPot.cookingWindowKey, null);
  assert.equal(offTofu.cookingWindowKey, null);
  if (browser) await withPromotionChrome({ base, cookie: firstCookie }, async ({ navigate, wait, evaluate, click }) => {
    const center = `document.querySelector('[data-kds-menu-task="${offPot.taskId}"]')`;
    const status = `document.querySelector('[data-kds-status-task="${offPot.taskId}"]')`;
    const addonStatus = `document.querySelector('[data-kds-status-task="${offTofu.taskId}"]')`;
    await navigate('/tdkkds');
    await wait(`${center}?.textContent.includes(${JSON.stringify(tuna.name)}) && ${center}?.textContent.includes(${JSON.stringify(tofu.name)})`, "bundle off: same-order pot and tofu in one box");
    assert.equal(await evaluate(`!!${addonStatus}`), false);
    await click(center);
    await wait(`${status}?.textContent.includes('조리중')`, 'bundle off representative started');
    for (let n = 0; n < 80 && (await row(offTofu)).status !== 'COOKING'; n++) await delay(100);
    assert.equal((await row(offTofu)).status, 'COOKING');
    await wait(`!${status}.disabled`, 'representative ready');
    await click(status);
    for (let n = 0; n < 120 && (await row(offPot)).status !== 'DONE'; n++) await delay(100);
    assert.equal((await row(offPot)).status, 'DONE');
    assert.equal((await row(offTofu)).status, 'DONE');
  });
  console.log("PASS bundle OFF same order:", JSON.stringify({ sessionId: offVisit.sessionId, orderId: offVisit.orderId, potTaskId: offPot.taskId, addonTaskId: offTofu.taskId, chrome: browser }));
  await query("UPDATE system_settings SET setting_value='1' WHERE setting_key='kds_order_bundle_enabled'");
  await query("UPDATE menus SET kds_group_key=? WHERE menu_id=?", [`real-tofu-${tuna.id}`, tuna.id]);
  if (browser) {
    const tagMenus = [];
    for (const name of ["목살추가 (200g)", "두부추가 (150g)", "콩나물추가 (150g)", "버섯 추가", "김치 추가", "아주긴추가메뉴이름".repeat(12)]) {
      tagMenus.push(await menu(name, "ADDON", 1));
    }
    const tagVisits = [];
    for (const count of [1, 3, 6]) tagVisits.push(await fixture([saury, ...tagMenus.slice(0, count)]));
    await withPromotionChrome({ base, cookie: firstCookie }, async ({ navigate, wait, evaluate, click, setViewport }) => {
      await navigate("/tdkkds");
      const center = visit => `document.querySelector('[data-kds-menu-task="${visit.tasks[saury.name].taskId}"]')`;
      const status = visit => `document.querySelector('[data-kds-status-task="${visit.tasks[saury.name].taskId}"]')`;
      let waitingDetailColor;
      for (const [index, visit] of tagVisits.entries()) {
        const count = [1, 3, 6][index];
        await wait(`${center(visit)}?.querySelectorAll('[data-kds-detail-item]').length === ${count}`, `${count} detail items`);
        const labels = await evaluate(`[...${center(visit)}.querySelectorAll('[data-kds-detail-item]')].map(e => e.textContent)`);
        for (const tag of tagMenus.slice(0, count)) assert.ok(labels.some(label => label.includes(tag.name)));
        assert.ok(labels.every((label, itemIndex) => (label.match(/·/g) ?? []).length === (itemIndex === 0 ? 0 : 1)), JSON.stringify(labels));
        const detailStyles = await evaluate(`[...${center(visit)}.querySelectorAll('[data-kds-detail-item]')].map(e => ({color:getComputedStyle(e).color,background:getComputedStyle(e).backgroundColor,parentColor:getComputedStyle(e.parentElement).color,padding:getComputedStyle(e).padding,border:getComputedStyle(e).borderWidth}))`);
        if (index === 0) waitingDetailColor = detailStyles[0].color;
        assert.ok(detailStyles.every(style => style.color === waitingDetailColor && style.color === style.parentColor && style.background === 'rgba(0, 0, 0, 0)' && style.padding === '0px' && style.border === '0px'), JSON.stringify(detailStyles));
        assert.notEqual(waitingDetailColor, 'rgb(255, 255, 255)');
        assert.equal(await evaluate(`!!${status(visit)}`), true);
      }
      await setViewport({ width: 600, height: 800, deviceScaleFactor: 1, mobile: false });
      const details = `${center(tagVisits[2])}.querySelectorAll('[data-kds-detail-item]')`;
      await wait(`new Set([...${details}].map(e => Math.round(e.getBoundingClientRect().top))).size > 1`, "details wrap on narrow screen");
      assert.equal(await evaluate(`[...${details}].every(e => e.getBoundingClientRect().right <= ${center(tagVisits[2])}.getBoundingClientRect().right + 1 && e.scrollWidth <= e.clientWidth + 1)`), true);
      const visitsByPalette = new Map();
      for (const visit of tagVisits) {
        const cardColor = await evaluate(`getComputedStyle(${center(visit)}.closest('section')).backgroundColor`);
        if (!visitsByPalette.has(cardColor)) visitsByPalette.set(cardColor, visit);
      }
      assert.deepEqual([...visitsByPalette.keys()].sort(), ['rgb(238, 245, 255)', 'rgb(246, 238, 255)']);
      for (const visit of visitsByPalette.values()) {
        await click(center(visit));
        await wait(`${status(visit)}?.textContent.includes('조리중')`, "cooking details visible");
        await wait(`!!${center(visit)}?.querySelector('[data-kds-detail-item]')`, "cooking details after server refresh");
        assert.equal(await evaluate(`getComputedStyle(${center(visit)}.querySelector('[data-kds-detail-item]')).color`), 'rgb(255, 255, 255)');
        assert.equal(await evaluate(`getComputedStyle(${center(visit)}.querySelector('[data-kds-detail-item]')).backgroundColor`), 'rgba(0, 0, 0, 0)');
        assert.equal(await evaluate(`getComputedStyle(${center(visit)}).color`), 'rgb(255, 255, 255)');
        await navigate('/tdkkds');
        await wait(`${status(visit)}?.textContent.includes('조리중') && !!${center(visit)}?.querySelector('[data-kds-detail-item]')`, "cooking details after reload");
        assert.equal(await evaluate(`getComputedStyle(${center(visit)}.querySelector('[data-kds-detail-item]')).color`), 'rgb(255, 255, 255)');
      }
      await wait(`!${status(tagVisits[0])}.disabled`, "cooking ready");
      await click(status(tagVisits[0]));
      for (let n = 0; n < 120 && (await row(tagVisits[0].tasks[saury.name])).status !== "DONE"; n++) await delay(100);
      assert.equal((await row(tagVisits[0].tasks[saury.name])).status, "DONE");
    });
    console.log("PASS Chrome detail text: 1, 3 and 6 entries, dot separators, narrow wrapping, long label, cooking and completed");
  }
  const visit = await fixture([saury, tuna, egg]);
  const extra = await fixture([tofu], visit.sessionId);
  const pots = [visit.tasks[saury.name], visit.tasks[tuna.name]];
  const addon = extra.tasks[tofu.name];
  const independent = visit.tasks[egg.name];
  const all = [...pots, addon];
  assert.ok(all.every(task => task.sessionId === visit.sessionId && task.tableId === visit.tableId));
  assert.ok(all[0].cookingWindowKey);
  assert.ok(all.every(task => task.cookingWindowKey === all[0].cookingWindowKey && task.status === "WAITING"));
  assert.equal(addon.kind, "SOLO");
  assert.equal(addon.simpleCook, true);
  assert.equal(addon.items[0].kdsKind, "ADDON");
  assert.equal(addon.items.some(item => item.kind === "COMPONENT"), false);

  // Keep the original task ID and snapshot but use a legacy compatibility key.
  await query("UPDATE kds_tasks SET compatibility_key=? WHERE task_id=?", [`legacy-${tofu.id}`, addon.taskId]);
  const refreshed = await state(addon);
  assert.equal(refreshed.taskId, addon.taskId);
  assert.equal(refreshed.cookingWindowKey, pots[0].cookingWindowKey);
  const ids = pots.map(task => task.taskId);
  const started = (await api(`/api/kitchen/tables/${visit.sessionId}/start`, {
    body: { action: "START", taskIds: ids, startSource: "MENU" },
  })).data;
  assert.deepEqual(started.taskIds.slice().sort((a, b) => a - b), [...ids, addon.taskId].sort((a, b) => a - b));
  await api(`/api/kitchen/tables/${visit.sessionId}/start`, {
    body: { action: "UNDO", batchStartId: started.batchStartId, taskIds: started.taskIds },
  });
  for (const task of all) assert.equal((await row(task)).status, "WAITING");

  if (browser) {
    await withPromotionChrome({ base, cookie: firstCookie }, async ({ navigate, wait, evaluate, click }) => {
      const center = task => `document.querySelector('[data-kds-menu-task="${task.taskId}"]')`;
      const status = task => `document.querySelector('[data-kds-status-task="${task.taskId}"]')`;
      await navigate("/tdkkds");
      await wait(`${center(pots[0])}?.textContent.includes(${JSON.stringify(tuna.name)}) && ${center(pots[0])}?.textContent.includes(${JSON.stringify(tofu.name)}) && !!${status(independent)}`, "same-window saury, tuna and tofu in one box");
      assert.equal(await evaluate(`!!${status(pots[1])} || !!${status(addon)}`), false);
      await evaluate("location.reload()");
      await wait(`${center(pots[0])}?.textContent.includes(${JSON.stringify(tofu.name)}) && !${status(addon)}`, "same row after reload");
      await evaluate(`(() => { window.realTofuRequests = []; const original = window.fetch.bind(window); window.fetch = (url, init) => original(url, init).then(response => { if (typeof url === "string" && url.startsWith("/api/kitchen/") && init?.method === "POST") response.clone().json().then(data => window.realTofuRequests.push({ url, body: init.body, status: response.status, data })); return response; }); })()`);
      await click(center(pots[0]));
      await wait(`${status(pots[0])}?.textContent.includes("조리중")`, "representative started");
      for (let attempt = 0; attempt < 80 && (await row(addon)).status !== "COOKING"; attempt++) await delay(100);
      for (const task of all) assert.equal((await row(task)).status, "COOKING");
      const options = (await api("/api/kitchen")).data.cookingSettings.boilTimeOptions;
      await wait(`!${center(pots[0])}.disabled`, "start request completed");
      await click(center(pots[0]));
      await wait(`!!document.querySelector('[data-kds-boil-choice="${pots[0].taskId}"]')`, "representative time picker");
      await click(`[...document.querySelector('[data-kds-boil-choice="${pots[0].taskId}"]').querySelectorAll('button')].find(button => button.textContent.trim() === ${JSON.stringify(String(options[0]))})`);
      await wait(`!document.querySelector('[data-kds-boil-choice="${pots[0].taskId}"]') && !${status(pots[0])}.disabled`, "representative time saved");
      await click(status(pots[0]));
      for (let attempt = 0; attempt < 120 && (await row(pots[0])).status !== "DONE"; attempt++) await delay(100);
      if ((await row(pots[0])).status !== "DONE") console.error("REAL_TOFU_COMPLETION_DIAGNOSTIC", JSON.stringify({
        tasks: await Promise.all(all.map(task => state(task))), requests: await evaluate("window.realTofuRequests"),
      }));
      for (const task of all) assert.equal((await row(task)).status, "DONE");
      assert.equal((await row(independent)).status, "WAITING");
      await evaluate("location.reload()");
      await wait(`document.readyState === 'complete' && !${status(addon)}`, "completed addon does not return as an independent row");
    });
  }
  console.log("PASS real tofu fixture:", JSON.stringify({ sessionId: visit.sessionId, tableId: visit.tableId,
    potTaskIds: ids, addonTaskId: addon.taskId, orderIds: [visit.orderId, extra.orderId], cookingWindowKey: pots[0].cookingWindowKey, chrome: browser }));
}
