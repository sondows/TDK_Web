import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

export async function verifyTabTableCounts({ base, api, act, menu, fixture, state, row, firstCookie, closeVisit }) {
  const pot = await menu("집계 찌개", "POT", 0, 0, 1);
  const fish = await menu("집계 고등어구이", "SOLO", 0, 0, 1);
  const egg = await menu("집계 계란말이", "SOLO", 0, 0, 1);
  const visits = [];
  const createVisit = async (number, menus) => {
    const visit = await fixture(menus, undefined, "WAITING", { physicalTableNo: String(number) });
    visits.push(visit); return visit;
  };
  const one = await createVisit(1, [pot, fish]), five = await createVisit(5, [pot, fish]), nine = await createVisit(9, [pot, egg]);
  const [onePot, oneFish, fivePot, fiveFish, ninePot, nineEgg] = [
    one.tasks[pot.name], one.tasks[fish.name], five.tasks[pot.name], five.tasks[fish.name], nine.tasks[pot.name], nine.tasks[egg.name],
  ];
  const finish = async targets => {
    const requests = [];
    for (const task of targets) {
      const current = await state(task);
      if (current.status === "WAITING") await act(current, "MENU");
    }
    const cooking = await Promise.all(targets.map(state));
    // Respect the existing quick-start undo guard instead of bypassing it.
    await delay(Math.max(...cooking.map(task => task.startUndoWindowMs ?? 5000)) + 150);
    for (const task of targets) {
      const current = await state(task);
      assert.equal(current.status, "COOKING");
      const result = (await act(current, "REQUEST_COMPLETION")).data;
      requests.push({ current, requestedAtMs: result.requestedAtMs, seconds: result.completionCountdownSeconds });
    }
    await delay(Math.max(...requests.map(request => request.seconds)) * 1000 + 150);
    for (const request of requests) await act(request.current, "FINALIZE_COMPLETION", { expectedRequestAtMs: request.requestedAtMs });
    for (const task of targets) assert.equal((await row(task)).status, "DONE");
  };
  await act(await state(onePot), "MENU");
  await act(await state(fiveFish), "MENU");
  await finish([fivePot, ninePot, nineEgg]);
  for (const [task, expected] of [[onePot, "COOKING"], [oneFish, "WAITING"], [fivePot, "DONE"], [fiveFish, "COOKING"], [ninePot, "DONE"], [nineEgg, "DONE"]]) {
    assert.equal((await row(task)).status, expected);
  }
  const orderIds = visits.map(visit => visit.orderId);
  const tab = name => `[...document.querySelectorAll('button[aria-pressed]')].find(button=>button.textContent.trim().startsWith('${name} '))`;
  const displayedIds = "[...new Set([...document.querySelectorAll('[data-kds-table-session] strong')].map(element=>Number(element.textContent.trim())))].sort((a,b)=>a-b)";
  await withPromotionChrome({ base, cookie: firstCookie }, async ({ navigate, wait, evaluate, click, screenshot }) => {
    // Keep unrelated test orders intact: filter only the test browser's JSON
    // response to our fixture orders. Production filtering remains untouched.
    const open = async () => {
      await navigate("/tdkkds");
      await wait("!window.__countFixturePage && !!document.querySelector('[data-kds-display]')", "fresh KDS page");
      await evaluate(`(() => {
        window.__countFixturePage = true;
        window.__countFixtureOrders = ${JSON.stringify(orderIds)};
        window.__countFixtureReads = 0;
        const original = window.fetch.bind(window);
        window.fetch = async (...args) => {
          const kitchenRead = new URL(typeof args[0] === 'string' ? args[0] : args[0].url, location.href).pathname === '/api/kitchen';
          if (kitchenRead && window.__countFixturePause && window.__countFixtureBody) return Response.json(window.__countFixtureBody);
          const response = await original(...args);
          if (!kitchenRead || !response.ok) return response;
          const body = await response.json();
          body.tasks = body.tasks.filter(task=>window.__countFixtureOrders.includes(task.orderId));
          window.__countFixtureBody = body;
          window.__countFixtureReads++;
          return Response.json(body);
        };
      })()`);
      await wait("window.__countFixtureReads > 0", "real API response filtered to isolated visits");
    };
    const verify = async (section, expectedKitchen, expectedStore, expectedIds, label) => {
      await click(tab(section));
      await wait(`${tab("주방")}?.textContent.trim() === '주방 ${expectedKitchen}' && ${tab("매장")}?.textContent.trim() === '매장 ${expectedStore}' &&
        JSON.stringify(${displayedIds}) === ${JSON.stringify(JSON.stringify(expectedIds))}`, label + " displayed IDs and counts");
      const actual = await evaluate(`({ kitchen:${tab("주방")}.textContent.trim(), store:${tab("매장")}.textContent.trim(), tables:${displayedIds} })`);
      console.log("PASS real Chrome table counts", label, section, JSON.stringify(actual));
    };
    const both = async (label, kitchen, store, kitchenIds, storeIds) => {
      await verify("주방", kitchen, store, kitchenIds, label);
      await verify("매장", kitchen, store, storeIds, label);
    };
    await open();
    await verify("주방", 2, 3, [1, 5], "initial cooking/waiting/done");
    await screenshot(".codex-backups/kds-tab-count-kitchen.png");
    await verify("매장", 2, 3, [1, 5, 9], "initial includes waiting-only and done-only store tables");
    await screenshot(".codex-backups/kds-tab-count-store.png");

    await act(await state(oneFish), "MENU");
    await both("waiting to cooking", 2, 3, [1, 5], [1, 5, 9]);
    // Prepare completion through one writer. Release real polling afterwards
    // to verify counts, without also dispatching browser finalizers mid-setup.
    await evaluate("window.__countFixturePause = true");
    await finish([onePot, oneFish, fiveFish]);
    await evaluate("window.__countFixturePause = false");
    await both("all fixture tables done", 0, 3, [], [1, 5, 9]);

    const extra = await fixture([egg], one.sessionId);
    orderIds.push(extra.orderId);
    await evaluate(`window.__countFixtureOrders = ${JSON.stringify(orderIds)}`);
    await both("third menu reopens table once", 1, 3, [1], [1, 5, 9]);

    await closeVisit(nine);
    assert.equal((await api("/api/kitchen")).data.tasks.some(task => task.orderId === nine.orderId), false);
    await both("closed visit no longer counted", 1, 2, [1], [1, 5]);
    const reopened = await createVisit(9, [egg]);
    orderIds.push(reopened.orderId);
    await evaluate(`window.__countFixtureOrders = ${JSON.stringify(orderIds)}`);
    await both("new visit excludes closed predecessor", 2, 3, [1, 9], [1, 5, 9]);

    await open();
    await both("reload and tab switching", 2, 3, [1, 9], [1, 5, 9]);
    const latest = (await api("/api/kitchen")).data.tasks.filter(task => orderIds.includes(task.orderId));
    assert.equal(latest.some(task => task.sessionId === nine.sessionId), false);
    assert.equal(latest.filter(task => task.sessionId === one.sessionId).length, 3);
    console.log("PASS isolated DB task states, multiple menu deduplication, closed/open visits, polling and reload");
  });
}
