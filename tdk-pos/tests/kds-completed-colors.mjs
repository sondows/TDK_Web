import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

export async function verifyCompletedColors({ base, act, menu, fixture, state, row, firstCookie }) {
  const pot = await menu("색상검증 찌개", "POT", 0, 1, 1);
  const egg = await menu("색상검증 계란말이", "SOLO", 0, 0, 1);
  const waitingMenu = await menu("색상검증 대기", "SOLO", 0);
  const visit = await fixture([pot, egg, waitingMenu]);
  const p = visit.tasks[pot.name], e = visit.tasks[egg.name], w = visit.tasks[waitingMenu.name];
  await act(p, "STATUS");
  await act(e, "STATUS");
  await withPromotionChrome({ base, cookie: firstCookie }, async ({ navigate, wait, evaluate, click }) => {
    const status = task => `document.querySelector('[data-kds-status-task="${task.taskId}"]')`;
    const center = task => `document.querySelector('[data-kds-menu-task="${task.taskId}"]')`;
    const read = task => evaluate(`(() => { const b=${status(task)}; return { number:b.firstElementChild.textContent, text:b.lastElementChild.textContent, numberColor:getComputedStyle(b.firstElementChild).color, textColor:getComputedStyle(b.lastElementChild).color, background:getComputedStyle(b).backgroundColor }; })()`);
    await navigate("/tdkkds");
    await wait(`${status(p)}?.textContent.includes('조리중') && !!${status(w)}`, "cooking and waiting rows");
    const waitingBefore = await read(w), cookingBefore = await read(e);
    await wait(`!${status(p)}.disabled`, "pot ready");
    await click(status(p));
    await wait(`${status(p)}?.lastElementChild.textContent === '완료중'`, "3 second completion");
    const pending = await read(p);
    assert.equal(pending.numberColor, "rgb(255, 255, 255)");
    assert.equal(pending.textColor, "rgb(255, 255, 255)");
    assert.ok(["rgb(109, 40, 217)", "rgb(196, 181, 253)"].includes(pending.background));
    await click(status(p));
    await wait(`${status(p)}?.textContent.includes('조리중')`, "completion cancelled");
    assert.equal((await row(p)).status, "COOKING");
    await delay(700);
    await wait(`!${status(p)}.disabled`, "cancel request settled");
    await click(status(p));
    for (const n of [3, 2, 1]) await wait(`${status(p)}?.firstElementChild.textContent === '${n}' && ${status(p)}?.lastElementChild.textContent === '완료중'`, `completion ${n}`);
    await wait(`${status(p)}?.lastElementChild.textContent === '(조리완료)' && ${center(p)}?.classList.contains('text-slate-400')`, "pot persisted completion rendered");
    const grey = await evaluate(`getComputedStyle(${center(p)}).color`);
    const donePot = await read(p);
    assert.equal(donePot.numberColor, grey);
    assert.equal(donePot.textColor, grey);
    assert.equal((await row(p)).status, "DONE");
    assert.deepEqual(await read(w), waitingBefore);
    const cookingAfter = await read(e);
    assert.equal(cookingAfter.numberColor, cookingBefore.numberColor);
    assert.equal(cookingAfter.textColor, cookingBefore.textColor);
    assert.equal(cookingAfter.background, cookingBefore.background);
    // Use the existing server completion API; the browser keeps its real clock.
    const current = await state(e);
    const requested = (await act(current, "REQUEST_COMPLETION")).data;
    await delay(requested.completionCountdownSeconds * 1000 + 100);
    await act(current, "FINALIZE_COMPLETION", { expectedRequestAtMs: requested.requestedAtMs });
    await wait(`${status(e)}?.lastElementChild.textContent === '(조리완료)' && ${center(e)}?.classList.contains('text-slate-400')`, "egg persisted completion rendered");
    const doneEgg = await read(e);
    assert.equal(doneEgg.numberColor, grey);
    assert.equal(doneEgg.textColor, grey);
    assert.equal((await row(e)).status, "DONE");
    const pState = await state(p), eState = await state(e);
    assert.ok(eState.completedAtMs > pState.completedAtMs);
    await delay(2100);
    assert.ok(Number((await read(p)).number) > Number(donePot.number));
    assert.ok(Number((await read(e)).number) > Number(doneEgg.number));
    console.log("PASS Chrome colors", JSON.stringify({ grey, donePot, doneEgg, waitingBefore, cookingBefore, pending }));
    // Wait through the actual 60 second boundary, retaining an active sibling.
    const end = pState.completedAtMs + 61_500;
    while (Date.now() < end) await delay(Math.min(1000, end - Date.now()));
    await wait(`${status(p)}?.firstElementChild.textContent === '1'`, "pot seconds become existing minute display");
    assert.equal((await read(p)).textColor, grey);
    assert.equal((await row(p)).status, "DONE");
    console.log("PASS Chrome real 60s boundary: active sibling retains completed row; seconds become 1 minute");
  });
}
