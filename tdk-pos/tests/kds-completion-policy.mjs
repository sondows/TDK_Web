import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

export async function verifyCompletionPolicy({ base, api, act, menu, fixture, state, row, query, firstCookie }) {
  const keep = await menu("표시 유지용 대기", "SOLO", 0);
  const cases = [];
  for (const timer of [0, 1]) {
    const addon = await menu(`독립 두부추가 ${timer ? "ON" : "OFF"}`, "ADDON", 1, 0, timer);
    const solo = await menu(`계란말이 ${timer ? "ON" : "OFF"}`, "SOLO", 0, 0, timer);
    for (const [config, kind] of [[addon, "ADDON"], [solo, "SOLO"]]) {
      const visit = await fixture([config, keep]);
      const task = visit.tasks[config.name];
      assert.equal(task.items[0].completionTimer, Boolean(timer));
      const [persisted] = await query("SELECT member_items,completion_timer FROM kds_tasks WHERE task_id=?", [task.taskId]);
      assert.equal(JSON.parse(persisted.member_items)[0].completionTimer, Boolean(timer));
      assert.equal(Boolean(persisted.completion_timer), Boolean(timer));
      cases.push({ task, kind, timer: Boolean(timer) });
    }
  }
  const potMenu = await menu("대표 찌개 경과 OFF", "POT", 0, 1, 0);
  const childMenu = await menu("종속 첨가 경과 ON", "ADDON", 1, 0, 1);
  const group = await fixture([potMenu, childMenu, keep]);
  const pot = group.tasks[potMenu.name], child = group.tasks[childMenu.name];
  await act(pot, "STATUS");
  assert.equal((await row(child)).status, "COOKING");
  await act(await state(pot), "STATUS");
  for (const task of [pot, child]) assert.equal((await row(task)).status, "WAITING");
  await act(await state(pot), "STATUS");
  cases.push({ task: pot, kind: "POT", timer: false });

  await withPromotionChrome({ base, cookie: firstCookie }, async ({ navigate, wait, evaluate, click, screenshot }) => {
    const control = task => `document.querySelector('[data-kds-status-task="${task.taskId}"]')`;
    const center = task => `document.querySelector('[data-kds-menu-task="${task.taskId}"]')`;
    const tab = name => `[...document.querySelectorAll('button[aria-pressed]')].find(e=>e.textContent.trim().startsWith('${name} '))`;
    await navigate("/tdkkds");
    await wait(`!!${control(pot)} && !!${control(cases[0].task)}`, "isolated policy fixtures");
    assert.equal(await evaluate(`!!${control(child)}`), false, "linked addon has no status button");
    for (const entry of cases.filter(entry => entry.kind === "ADDON")) {
      const task = entry.task;
      await click(center(task));
      await wait(`${control(task)}?.textContent === '3완료중'`, "ADDON 3s start independent of elapsed flag");
      const pending = await evaluate(`(() => { const b=${control(task)}; return {number:getComputedStyle(b.firstElementChild).color,label:getComputedStyle(b.lastElementChild).color,background:getComputedStyle(b).backgroundColor}; })()`);
      assert.equal(pending.number, "rgb(255, 255, 255)");
      assert.equal(pending.label, "rgb(255, 255, 255)");
      assert.ok(["rgb(109, 40, 217)", "rgb(196, 181, 253)"].includes(pending.background));
      await click(control(task));
      await wait(`${control(task)}?.textContent.includes('대기중')`, "cross-button countdown cancel");
      await delay(3200);
      assert.equal((await row(task)).status, "WAITING");
      await click(control(task));
      for (const n of [3, 2, 1]) await wait(`${control(task)}?.textContent === '${n}완료중'`, `${n} and completion label`);
      await wait(`${center(task)}?.classList.contains('text-slate-400')`, "ADDON actual completion");
      assert.equal((await row(task)).status, "DONE");
    }
    let soloUndoWindowMs = 0;
    for (const entry of cases.filter(entry => entry.kind === "SOLO")) {
      const started = (await act(entry.task, "STATUS")).data;
      assert.ok(started.startUndoWindowMs > 0);
      soloUndoWindowMs = Math.max(soloUndoWindowMs, started.startUndoWindowMs);
    }
    await delay(soloUndoWindowMs + 100);
    for (const entry of cases.filter(entry => entry.kind !== "ADDON")) {
      const current = await state(entry.task);
      const request = (await act(current, "REQUEST_COMPLETION", entry.kind === "POT"
        ? { completionInputButton: "STATUS", potStatusCompletion: true } : {})).data;
      await act(current, "CANCEL_COMPLETION", { expectedRequestAtMs: request.requestedAtMs });
      assert.equal((await row(current)).status, "COOKING");
      const restarted = (await act(await state(current), "REQUEST_COMPLETION", entry.kind === "POT"
        ? { completionInputButton: "STATUS", potStatusCompletion: true } : {})).data;
      if (entry.kind === "POT") assert.equal(restarted.completionCountdownSeconds, 3);
      await delay(restarted.completionCountdownSeconds * 1000 + 100);
      await act(await state(current), "FINALIZE_COMPLETION", { expectedRequestAtMs: restarted.requestedAtMs });
      assert.equal((await row(current)).status, "DONE");
    }
    assert.equal((await row(child)).status, "DONE");
    const completedFacts = await Promise.all(cases.map(async entry => {
      const current = await state(entry.task);
      assert.equal(current.status, "DONE");
      assert.ok(current.completedAtMs > 0);
      return { taskId: current.taskId, completedAtMs: current.completedAtMs };
    }));
    const verify = async section => {
      for (const entry of cases) {
        const b = control(entry.task);
        await wait(`${b}?.lastElementChild.textContent === '(조리완료)'`, `${section} completed ${entry.kind}`);
        if (entry.timer) {
          await wait(`${b}?.children.length === 2 && /^\\d+$/.test(${b}.firstElementChild.textContent)`, `${section} timer ON number`);
          const color = await evaluate(`getComputedStyle(${b}.firstElementChild).color`);
          const grey = await evaluate(`(() => {const e=document.createElement('span');e.style.color='var(--color-slate-400)';document.body.append(e);const color=getComputedStyle(e).color;e.remove();return color;})()`);
          assert.equal(color, grey);
        } else {
          assert.equal(await evaluate(`${b}.children.length`), 1, `${section} OFF has no number slot`);
          assert.equal(await evaluate(`${b}.textContent`), "(조리완료)");
        }
      }
      assert.equal(await evaluate(`!!${control(child)}`), false);
      console.log(`PASS Chrome ${section}: ADDON simple ON elapsed OFF/ON, SOLO OFF/ON, representative OFF with child ON`);
    };
    // Keep an unfinished sibling so both completed and active rows remain visible.
    await navigate("/tdkkds");
    await verify("주방");
    await screenshot(".codex-backups/kds-completion-policy-kitchen.png");
    await click(tab("매장"));
    await wait(`${tab("매장")}?.getAttribute('aria-pressed') === 'true'`, "store section");
    await verify("매장");
    await screenshot(".codex-backups/kds-completion-policy-store.png");
    await evaluate("location.reload()");
    await wait(`!!${control(pot)}`, "reload");
    await verify("새로고침 주방");
    await click(tab("매장"));
    await wait(`${tab("매장")}?.getAttribute('aria-pressed') === 'true'`, "store after reload");
    await verify("새로고침 매장");
    const after = (await api("/api/kitchen")).data.tasks;
    for (const fact of completedFacts) {
      const current = after.find(task => task.taskId === fact.taskId);
      assert.equal(current.status, "DONE");
      assert.equal(current.completedAtMs, fact.completedAtMs);
    }
  });
  console.log("PASS completion policy: persisted completion time, ADDON cancellation and representative start/undo/completion retained");
}
