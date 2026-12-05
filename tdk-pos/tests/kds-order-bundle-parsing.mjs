import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

export async function verifyOrderBundleParsing({ base, api, menu, fixture, query, firstCookie }) {
  const keys = ["kds_order_bundle_enabled", "kds_order_bundle_minutes"];
  const set = async (enabled, minutes) => {
    for (const [key, value] of [[keys[0], enabled], [keys[1], minutes]]) {
      if (value === undefined) await query("DELETE FROM system_settings WHERE setting_key=?", [key]);
      else await query("INSERT INTO system_settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)", [key, value]);
    }
  };
  const read = async expected => {
    const actual = (await api("/api/kitchen")).data.orderBundleSettings;
    assert.deepEqual(actual, expected);
  };
  for (const [enabled, minutes, expected] of [
    [undefined, undefined, { enabled: false, minutes: 3 }],
    ["1", undefined, { enabled: true, minutes: 3 }],
    ["1", "", { enabled: false, minutes: 3 }],
    ["1", "61", { enabled: false, minutes: 3 }],
    ["true", "3", { enabled: false, minutes: 3 }],
    ["1", "1", { enabled: true, minutes: 1 }],
    ["1", "60", { enabled: true, minutes: 60 }],
    ["0", "60", { enabled: false, minutes: 60 }],
  ]) {
    await set(enabled, minutes);
    await read(expected);
  }
  console.log("PASS TEST DB normal settings reader: missing rows, missing minutes, invalid values, exact enabled string, 1/60 boundaries");

  const pot = await menu("묶음파싱 대표찌개", "POT", 0);
  const otherPot = await menu("묶음파싱 다른찌개", "POT", 0);
  const sameAddon = await menu("묶음파싱 동일주문첨가", "ADDON", 0);
  const crossAddon = await menu("묶음파싱 별도주문첨가", "ADDON", 0);
  const solo = await menu("묶음파싱 독립메뉴", "SOLO", 0);
  for (const addon of [sameAddon, crossAddon]) {
    await query("UPDATE menus SET kds_group_key=? WHERE menu_id=?", [`b04-addon-${addon.id}`, addon.id]);
  }
  const priorIds = [];
  const persisted = async ids => ids.length ? query(`SELECT task_id,status,cooking_group_id,cooking_started_at_ms,changed_at_ms,member_items
    FROM kds_tasks WHERE task_id IN (${ids.map(() => "?").join(",")}) ORDER BY task_id`, ids) : [];
  const element = (task, kind) => `document.querySelector('[data-kds-${kind}-task="${task.taskId}"]')`;
  await withPromotionChrome({ base, cookie: firstCookie }, async ({ navigate, wait, click, evaluate, screenshot }) => {
    for (const [label, rawEnabled, rawMinutes, enabled] of [
      ["ON", "1", "3", true], ["ON to OFF", "0", "3", false],
      ["OFF to ON", "1", "3", true], ["invalid minutes OFF fallback", "1", "61", false],
    ]) {
      const before = await persisted(priorIds);
      await set(rawEnabled, rawMinutes);
      await read({ enabled, minutes: rawMinutes === "61" ? 3 : Number(rawMinutes) });
      assert.deepEqual(await persisted(priorIds), before, "setting changes do not rewrite earlier durable tasks");
      const first = await fixture([pot, sameAddon, solo]);
      const second = await fixture([otherPot, crossAddon], first.sessionId);
      assert.deepEqual(await persisted(priorIds), before, "new isolated visits leave earlier tasks intact");
      const representative = first.tasks[pot.name], same = first.tasks[sameAddon.name], independent = first.tasks[solo.name];
      const other = second.tasks[otherPot.name], cross = second.tasks[crossAddon.name];
      const all = [representative, same, independent, other, cross];
      await navigate("/tdkkds");
      await wait(`!!${element(representative, "menu")} && !${element(representative, "menu")}.disabled`, label + " representative ready");
      assert.equal(await evaluate(`${element(representative, "menu")}.textContent.includes(${JSON.stringify(otherPot.name)})`), enabled);
      assert.ok(await evaluate(`${element(representative, "menu")}.textContent.includes(${JSON.stringify(sameAddon.name)})`));
      assert.equal(await evaluate(`!!${element(other, "status")}`), !enabled);
      await evaluate(`(() => {
        window.bundleReplies = [];
        const original = window.fetch.bind(window);
        window.fetch = async (url, init) => {
          const response = await original(url, init);
          if (typeof url === 'string' && url.startsWith('/api/kitchen/') && init?.method === 'POST') {
            window.bundleReplies.push({url, body:await response.clone().json()});
          }
          return response;
        };
      })()`);
      await click(element(representative, "menu"));
      await wait(`window.bundleReplies?.length > 0 && ${element(representative, "status")}?.textContent.includes('조리중')`, label + " real start response and UI");
      assert.equal(await evaluate("window.bundleReplies[0].body.success"), true);
      const expected = new Map(all.map(task => [task.taskId,
        task === independent || (!enabled && (task === other || task === cross)) ? "WAITING" : "COOKING"]));
      for (let attempt = 0; attempt < 50; attempt++) {
        const rows = await persisted(all.map(task => task.taskId));
        if (rows.every(task => task.status === expected.get(task.task_id))) break;
        await delay(100);
      }
      const rows = await persisted(all.map(task => task.taskId));
      for (const task of rows) assert.equal(task.status, expected.get(task.task_id), label + " target " + task.task_id);
      const after = (await api("/api/kitchen")).data.tasks.filter(task => all.some(candidate => candidate.taskId === task.taskId));
      assert.deepEqual(after.map(task => task.taskId).sort((a,b)=>a-b), all.map(task => task.taskId).sort((a,b)=>a-b));
      console.log("PASS TEST DB + Chrome", label, JSON.stringify({ sessionId: first.sessionId,
        cooking: rows.filter(task => task.status === "COOKING").map(task => task.task_id),
        waiting: rows.filter(task => task.status === "WAITING").map(task => task.task_id), priorTasksUnchanged: priorIds.length }));
      priorIds.push(...all.map(task => task.taskId));
    }
    await screenshot(".codex-backups/kds-b04-bundle-parsing.png");
  });
}
