import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { withPromotionChrome } from './promotion-admin-browser.mjs';
import { verifyStage1Closeout } from './kds-stage1-closeout.mjs';

export async function verifyImmediateDiagnostics(context) {
  const { base, api, menu, fixture, state, row, query, firstCookie, otherCookie } = context;
  const solo = await menu('즉시오류 일반', 'SOLO', 0, 0, 1);
  const pot = await menu('즉시오류 찌개', 'POT', 0, 1);
  const addon = await menu('즉시오류 연결첨가', 'ADDON', 0);
  await query('UPDATE menus SET kds_group_key=? WHERE menu_id=?', ['diagnostic-addon', addon.id]);
  const ordinary = (await fixture([solo])).tasks[solo.name];
  const grouped = await fixture([pot, addon]);
  const stew = grouped.tasks[pot.name], linked = grouped.tasks[addon.name];
  const settings = (await api('/api/kitchen')).data.cookingSettings;
  const minutes = settings.boilTimeOptions.find(value => value !== settings.defaultBoilTimeMinutes);
  assert.ok(minutes);
  const status = task => `document.querySelector('[data-kds-status-task="${task.taskId}"]')`;
  const center = task => `document.querySelector('[data-kds-menu-task="${task.taskId}"]')`;
  const install = `(() => {
    window.kdsDiagnostic = { requests:[], polls:[], alerts:[] };
    const original = window.fetch.bind(window);
    window.fetch = async (url, init) => {
      const path = typeof url === 'string' ? url : url.url;
      if (!path.startsWith('/api/kitchen')) return original(url,init);
      const start = performance.now(), at = Date.now();
      const body = init?.body ? JSON.parse(init.body) : null;
      const entry = {at,path,action:body?.action,expectedStatus:body?.expectedStatus,
        expectedChangedAtMs:body?.expectedChangedAtMs};
      try {
        const response = await original(url,init);
        entry.headersElapsedMs = performance.now()-start;
        const result = await response.clone().json();
        entry.elapsedMs = performance.now()-start; entry.status = response.status;
        entry.response = {success:result.success,message:result.message,status:result.status,
          changedAtMs:result.changedAtMs,requestedAtMs:result.requestedAtMs,boilTimeMinutes:result.boilTimeMinutes};
        if(body) window.kdsDiagnostic.requests.push(entry);
        else window.kdsDiagnostic.polls.push({at,receivedAt:Date.now(),serverNowMs:result.serverNowMs});
        return response;
      } catch(error) { entry.elapsedMs=performance.now()-start; entry.networkError=String(error); window.kdsDiagnostic.requests.push(entry); throw error; }
    };
    new MutationObserver(() => { const message=document.querySelector('[role="alert"]')?.textContent;
      if(message && window.kdsDiagnostic.alerts.at(-1)?.message!==message) window.kdsDiagnostic.alerts.push({at:Date.now(),message});
    }).observe(document.body,{childList:true,subtree:true,characterData:true});
  })()`;
  let trace;
  await withPromotionChrome({ base, cookie: firstCookie }, async ({ navigate, wait, click, evaluate, screenshot }) => {
    try {
    await navigate('/tdkkds');
    await wait(`!!${status(ordinary)} && !${status(ordinary)}.disabled`, 'initial KDS');
    await evaluate(install);
    await click(status(ordinary));
    await wait(`window.kdsDiagnostic.requests.some(r=>r.path.endsWith('/tasks/${ordinary.taskId}') && r.status===200)`, 'ordinary start response');
    assert.equal((await row(ordinary)).status,'COOKING');
    await wait(`!!${status(stew)} && !${status(stew)}.disabled`, 'representative ready');
    await click(status(stew));
    await wait(`${status(stew)}?.textContent.includes('조리중') && !${center(stew)}.disabled`, 'representative cooking');
    await wait(`window.kdsDiagnostic.requests.some(r=>r.status===200 && (r.path.endsWith('/tasks/${stew.taskId}') || r.path.endsWith('/tables/${grouped.sessionId}/start')))`, 'representative server commit');
    for (const task of [stew,linked]) assert.equal((await row(task)).status,'COOKING');
    await click(center(stew));
    const choice = `document.querySelector('[data-kds-boil-choice="${stew.taskId}"]')`;
    await wait(`!!${choice}`,'time picker');
    await click(`[...${choice}.querySelectorAll('button')].find(button=>button.textContent.trim()==='${minutes}')`);
    await wait(`window.kdsDiagnostic.requests.some(r=>r.action==='SET_BOIL_TIME' && r.status===200)`, 'time save response');
    assert.equal((await state(stew)).boilTimeMinutes,minutes);
    trace = await evaluate('window.kdsDiagnostic');
    await navigate('/tdkkds');
    await wait(`${center(stew)}?.querySelector('[data-kds-boil-time]')?.textContent.trim()==='${minutes}'`, 'saved time after reload');
    await evaluate(install);
    await click(status(stew));
    await wait(`${status(stew)}?.lastElementChild?.textContent==='완료중'`, 'representative completion');
    await wait(`window.kdsDiagnostic.requests.some(r=>r.action==='REQUEST_COMPLETION' || r.action==='REQUEST')`, 'completion response recorded');
    for(let i=0;i<70 && (await row(stew)).status!=='DONE';i++) await delay(100);
    for(const task of [stew,linked]) assert.equal((await row(task)).status,'DONE');
    const after = await evaluate('window.kdsDiagnostic');
    trace.requests.push(...after.requests); trace.polls.push(...after.polls); trace.alerts.push(...after.alerts);
    await screenshot('.codex-backups/kds-immediate-diagnostics.png');
    } catch (error) {
      const browser = await evaluate('window.kdsDiagnostic').catch(() => null);
      const database = await query('SELECT task_id,status,changed_at_ms,cooking_started_at_ms,cooking_completed_at_ms FROM kds_tasks WHERE task_id IN (?,?,?)',
        [ordinary.taskId,stew.taskId,linked.taskId]);
      await writeFile('.codex-backups/kds-immediate-failure.json', JSON.stringify({ browser, database },null,2));
      throw error; // Inspect persisted state before any manual retry; runner then cleans only its fixtures.
    }
  });
  assert.equal(trace.alerts.length,0);
  assert.ok(trace.requests.every(r=>r.status===200));
  await writeFile('.codex-backups/kds-immediate-request-timings.json',JSON.stringify(trace,null,2));
  console.log('PASS Chrome immediate diagnostics',JSON.stringify(trace));
  // Existing runner covers concurrent starts/crossing. Also send two completion snapshots concurrently.
  const completion = (await fixture([solo])).tasks[solo.name];
  await api(`/api/kitchen/tasks/${completion.taskId}`,{body:{action:'MENU',expectedStatus:completion.status,expectedChangedAtMs:completion.changedAtMs}});
  await delay(3100);
  const cooking = await state(completion);
  const results = await Promise.all([firstCookie,otherCookie].map(cookie=>api(`/api/kitchen/tasks/${cooking.taskId}`,{
    cookie,expected:null,body:{action:'REQUEST_COMPLETION',expectedStatus:cooking.status,expectedChangedAtMs:cooking.changedAtMs,completionInputButton:'MENU'},
  })));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  assert.equal((await row(completion)).status,'COOKING');
  console.log('PASS concurrent completion requests',JSON.stringify({taskId:cooking.taskId,statuses:results.map(r=>r.status)}));
  await verifyStage1Closeout(context);
}
