import assert from 'node:assert/strict';
import { withPromotionChrome } from './promotion-admin-browser.mjs';

export async function verifyStage1Closeout({ base, api, menu, fixture, state, row, query, firstCookie, otherCookie }) {
  const existingView = (await api('/api/kitchen')).data.tasks;
  const closedTasks = await query("SELECT t.task_id FROM kds_tasks t JOIN orders o ON o.order_id=t.order_id JOIN table_sessions s ON s.session_id=o.session_id WHERE s.status<>'OPEN' AND t.status IN ('WAITING','COOKING')");
  const closedIds = new Set(closedTasks.map(t => Number(t.task_id)));
  assert.ok(existingView.every(task => !closedIds.has(task.taskId)));
  console.log('PASS historical inactive-session tasks absent from KDS', { historicalCount: closedIds.size, visibleTaskIds: existingView.map(t => t.taskId) });
  const solo = await menu('동시시작', 'SOLO', 0);
  const pot = await menu('동시대표찌개', 'POT', 0);
  const addon = await menu('연결첨가', 'ADDON', 0);
  await query('UPDATE menus SET kds_group_key=? WHERE menu_id=?', ['closeout-addon', addon.id]);
  const single = await fixture([solo]);
  const grouped = await fixture([pot, addon]);
  const independent = await fixture([addon], grouped.sessionId, 'WAITING', { outsideBundle: true, outsideBundleMinutes: 8 });
  const target = single.tasks[solo.name];
  const browserTargets = [target];
  const root = grouped.tasks[pot.name];
  browserTargets.push(root);
  const linked = grouped.tasks[addon.name];
  const outside = independent.tasks[addon.name];
  const request = (task, action, cookie, extra = {}) => api(`/api/kitchen/tasks/${task.taskId}`, {
    cookie, expected: null, body: { action, expectedStatus: task.status, expectedChangedAtMs: task.changedAtMs, ...extra },
  });
  const startBoth = async task => {
    const results = await Promise.all([request(task, 'MENU', firstCookie), request(task, 'MENU', otherCookie)]);
    assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
    const persisted = await row(task); assert.equal(persisted.status, 'COOKING');
    assert.equal(Number(persisted.changed_at_ms), Number(persisted.cooking_started_at_ms));
    const views = await Promise.all([api('/api/kitchen', { cookie: firstCookie }), api('/api/kitchen', { cookie: otherCookie })]);
    const snapshots = views.map(v => v.data.tasks.find(t => t.taskId === task.taskId));
    assert.deepEqual(snapshots[0], snapshots[1]);
    console.log('PASS concurrent START', JSON.stringify({ taskId: task.taskId, statuses: results.map(r => r.status), status: persisted.status }));
  };
  await startBoth(target);
  // Representative rows issue the existing table START endpoint with selected POT IDs.
  const starts = await Promise.all([firstCookie, otherCookie].map(cookie => api(`/api/kitchen/tables/${grouped.sessionId}/start`, {
    cookie, expected: null, body: { action: 'START', taskIds: [root.taskId], startSource: 'MENU' },
  })));
  assert.deepEqual(starts.map(r => r.status).sort(), [200, 409]);
  assert.equal((await row(root)).status, 'COOKING'); assert.equal((await row(linked)).status, 'COOKING');
  assert.equal((await row(outside)).status, 'WAITING');
  assert.equal(Number((await row(root)).cooking_started_at_ms), Number((await row(linked)).cooking_started_at_ms));
  console.log('PASS representative START + linked ADDON, independent ADDON unchanged', starts.map(r => r.status));
  for (const reverse of [false, true]) {
    const visit = await fixture([solo]); const task = visit.tasks[solo.name];
    browserTargets.push(task);
    const calls = [() => request(task, 'MENU', firstCookie), () => request(task, 'REQUEST_COMPLETION', otherCookie, { completionInputButton: 'STATUS' })];
    if (reverse) calls.reverse();
    const responses = await Promise.all(calls.map(run => run()));
    const db = await query('SELECT status,cooking_started_at_ms,cooking_completed_at_ms,previous_state FROM kds_tasks WHERE task_id=?', [task.taskId]);
    assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
    assert.equal(db[0].status, 'COOKING'); assert.ok(db[0].cooking_started_at_ms); assert.equal(db[0].cooking_completed_at_ms, null);
    assert.equal(JSON.parse(db[0].previous_state).completionRequest ?? null, null);
    console.log('PASS START/completion crossing', JSON.stringify({ reverse, statuses: responses.map(r => r.status), taskId: task.taskId }));
  }
  // Independently authenticated browser profiles must converge after the real requests.
  for (const cookie of [firstCookie, otherCookie]) {
    await withPromotionChrome({ base, cookie }, async ({ navigate, wait, screenshot }) => {
      await navigate('/tdkkds');
      for (const task of browserTargets) await wait(`document.querySelector('[data-kds-status-task="${task.taskId}"]')?.textContent.includes('조리중')`, 'concurrent task state');
      await screenshot(`.codex-backups/kds-closeout-session-${cookie === firstCookie ? 'a' : 'b'}.png`);
    });
  }
  assert.equal((await state(target)).status, 'COOKING');
  console.log('PASS two independent Chrome profiles converge');
}
