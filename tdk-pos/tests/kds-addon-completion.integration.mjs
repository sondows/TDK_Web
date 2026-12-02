import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";
import { verifyPotControls } from "./kds-pot-controls.mjs";
import { verifyTableControls } from "./kds-table-controls.mjs";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const base = new URL(process.env.TDK_KDS_TEST_URL ?? "http://localhost:3000");
assert.ok(["localhost", "127.0.0.1"].includes(base.hostname) && base.protocol === "http:" && base.href === base.origin + "/");
const database = await fetch(new URL("/api/db-test", base)).then(response => response.json());
assert.equal(database.result[0].database_name.toUpperCase(), "TDK_POS_TEST");
const db = await mysql.createConnection({
  host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER,
  password: process.env.DB_PASSWORD, database: "TDK_POS_TEST",
});
const query = async (sql, args = []) => (await db.execute(sql, args))[0];
const first = async (sql, args = []) => (await query(sql, args))[0];
const insert = async (sql, args) => Number((await query(sql, args)).insertId);
const tag = "ZZKDS" + randomBytes(5).toString("hex");
const hash = value => createHash("sha256").update(value).digest("hex");
const tables = [], sessions = [], orders = [], menus = [], credentials = [], qrSessions = [];
let staffId, firstCookie, otherCookie;

async function login(program = "KDS") {
  const trust = randomBytes(32).toString("base64url");
  const session = randomBytes(32).toString("base64url");
  const row = { trustId: await insert("INSERT INTO program_trust_tokens (program,token_hash,enrolled_by_staff_id) VALUES (?,?,?)", [program, hash(trust), staffId]) };
  credentials.push(row);
  row.sessionId = await insert(`INSERT INTO staff_sessions (staff_id,trust_token_id,session_token_hash,session_type,status)
    VALUES (?,?,?,?,'ACTIVE')`, [staffId, row.trustId, hash(session), program]);
  return `tdk_${program.toLowerCase()}_session=${session}; tdk_${program.toLowerCase()}_trust_${row.trustId}=${trust}`;
}

async function api(path, { body, cookie = firstCookie, expected = 200 } = {}) {
  const response = await fetch(new URL(path, base), {
    method: body ? "POST" : "GET", cache: "no-store", redirect: "manual",
    signal: AbortSignal.timeout(15000),
    headers: { ...(cookie && { cookie }), ...(body && { "Content-Type": "application/json", origin: base.origin }) },
    body: body && JSON.stringify(body),
  });
  const data = await response.json();
  if (expected !== null) assert.equal(response.status, expected, `${path} ${JSON.stringify(data).slice(0, 250)}`);
  return { status: response.status, data };
}

async function fixture(menuIds, existingSessionId) {
  let sessionId = existingSessionId;
  if (!sessionId) {
    const tableName = tag + tables.length;
    const tableId = await insert("INSERT INTO dining_tables (table_no,capacity,is_active) VALUES (?,4,1)", [tableName]);
    tables.push({ tableName, tableId });
    sessionId = await insert("INSERT INTO table_sessions (table_id,status,person_count) VALUES (?,'OPEN',2)", [tableId]);
    sessions.push(sessionId);
  }
  const orderId = await insert("INSERT INTO orders (session_id,order_type,status) VALUES (?,'POS','ACCEPTED')", [sessionId]);
  orders.push(orderId);
  const items = await Promise.all(menuIds.map(menu => insert(`INSERT INTO order_items (order_id,menu_id,item_name,qty,unit_price,total_amount)
    VALUES (?,?,?,?,1000,?)`, [orderId, menu.id, menu.name, menu.qty ?? 1, 1000 * (menu.qty ?? 1)])));
  const { data } = await api("/api/kitchen");
  const tasks = data.tasks.filter(task => task.orderId === orderId);
  assert.equal(tasks.length, menuIds.length);
  assert.ok(tasks.every(task => task.status === "WAITING"));
  return { sessionId, orderId, tableId: tasks[0].tableId, items, tasks: Object.fromEntries(tasks.map(task => [task.items[0].name, task])) };
}

function act(task, action, options = {}) {
  const { cookie, expected, ...body } = options;
  return api(`/api/kitchen/tasks/${task.taskId}`, { cookie, expected,
    body: { action, expectedStatus: task.status, expectedChangedAtMs: task.changedAtMs, ...body } });
}
const row = task => first("SELECT status,changed_at_ms,cooking_started_at_ms FROM kds_tasks WHERE task_id=?", [task.taskId]);
const state = async task => (await api("/api/kitchen")).data.tasks.find(candidate => candidate.taskId === task.taskId);
async function closeVisit(fixture) {
  await query("UPDATE table_sessions SET status='CLOSED',closed_at=NOW() WHERE session_id=?", [fixture.sessionId]);
}
async function cancelItem(fixture, duringCancel) {
  const cancel = "UPDATE order_items SET status='CANCELLED' WHERE order_item_id=? AND order_id=?";
  const args = [fixture.items[0], fixture.orderId];
  if (!duringCancel) {
    await query(cancel, args);
    return;
  }
  await db.beginTransaction();
  try {
    await query("SELECT session_id FROM table_sessions WHERE session_id=? FOR UPDATE", [fixture.sessionId]);
    await query(cancel, args);
    let settled = false;
    const completion = duringCancel().then(
      result => { settled = true; return { result }; },
      error => { settled = true; return { error }; },
    );
    await delay(200);
    assert.equal(settled, false, "completion waits for the order cancellation transaction");
    await db.commit();
    const outcome = await completion;
    if (outcome.error) throw outcome.error;
    return outcome.result;
  } finally {
    await db.rollback();
  }
}

async function openOrderReaders(visit) {
  const posCookie = await login("POS");
  const hosCookie = await login("HOS");
  const token = randomBytes(32).toString("base64url");
  qrSessions.push(await insert(`INSERT INTO qr_sessions (session_id,table_id,token_hash,access_grant_source,access_granted_at)
    VALUES (?,?,?,'LEGACY',NOW())`, [visit.sessionId, visit.tableId, hash(token)]));
  const qrCookie = `tdkon_qr_session=${token}`;
  return async () => {
    const [pos, hos, qr] = await Promise.all([
      api("/api/pos/kitchen", { cookie: posCookie }),
      api(`/api/hos/tables/${visit.tableId}`, { cookie: hosCookie }),
      api("/api/qr/table-orders", { cookie: qrCookie }),
    ]);
    return {
      pos: pos.data.tasks.filter(task => task.orderId === visit.orderId),
      hos: hos.data.orders.find(order => order.orderId === visit.orderId),
      qr: qr.data.posItems.filter(item => item.orderId === visit.orderId),
      qrOrder: qr.data.posOrders.find(order => order.orderId === visit.orderId),
    };
  };
}

try {
  assert.equal((await first("SELECT DATABASE() AS name")).name.toUpperCase(), "TDK_POS_TEST");
  staffId = await insert(`INSERT INTO staff (staff_code,admin_login_id,name,employee_pin_hash,role,is_active,kds_enabled,pos_enabled,hos_enabled)
    VALUES (?,?,?,'fixture-pin-is-not-used','STAFF',1,1,1,1)`, [tag, tag.toLowerCase(), tag]);
  firstCookie = await login();
  otherCookie = await login();
  const category = await first("SELECT category_id FROM menu_categories WHERE is_active=1 ORDER BY category_id LIMIT 1");
  const menu = async (label, kind, simple, postCookTimer = 0) => {
    const name = `${label} ${tag}`;
    const id = await insert(`INSERT INTO menus (menu_code,pos_name,category_id,price,is_active,kds_visible,kds_kind,kds_group_key,kds_simple_cook,kds_post_cook_timer)
      VALUES (?,?,?,1000,1,1,?,?,?,?)`, [tag + menus.length, name, category.category_id, kind, kind === "POT" ? tag + menus.length : null, simple, postCookTimer]);
    menus.push(id);
    return { id, name };
  };
  const addon = await menu("두부추가", "ADDON", 1);
  const stew = await menu("흑돼지김치찌개", "POT", 0);
  const solo = await menu("계란말이", "SOLO", 0);
  const plainAddon = await menu("찌개첨가", "ADDON", 0);
  const mixed = await fixture([addon, stew, solo]);
  const addonTask = mixed.tasks[addon.name];
  const potTask = mixed.tasks[stew.name];
  const soloTask = mixed.tasks[solo.name];
  await act(addonTask, "ADDON_COMPLETE", { cookie: null, expected: 401 });
  for (const task of [potTask, soloTask]) {
    await act(task, "ADDON_COMPLETE", { expected: 409 });
    assert.equal((await row(task)).status, "WAITING");
  }

  const concurrent = (await fixture([plainAddon])).tasks[plainAddon.name];
  const results = await Promise.all([
    act(concurrent, "ADDON_COMPLETE", { expected: null }),
    act(concurrent, "ADDON_COMPLETE", { expected: null, cookie: otherCookie }),
  ]);
  assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
  assert.equal((await row(concurrent)).status, "DONE");
  assert.equal((await row(concurrent)).cooking_started_at_ms, null);

  const cancelled = await fixture([addon]);
  const cancelledTask = cancelled.tasks[addon.name];
  await cancelItem(cancelled);
  await act(cancelledTask, "ADDON_COMPLETE", { expected: 409 });
  assert.equal((await row(cancelledTask)).status, "WAITING");
  const closed = await fixture([addon]);
  await closeVisit(closed);
  await act(closed.tasks[addon.name], "ADDON_COMPLETE", { expected: 409 });

  // Race with a cancel transaction that holds the same visit lock used by POS.
  const race = await fixture([addon]);
  const raceDb = await mysql.createConnection({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER,
    password: process.env.DB_PASSWORD, database: "TDK_POS_TEST",
  });
  try {
    await raceDb.beginTransaction();
    await raceDb.execute("SELECT session_id FROM table_sessions WHERE session_id=? FOR UPDATE", [race.sessionId]);
    await raceDb.execute("UPDATE order_items SET status='CANCELLED' WHERE order_item_id=?", [race.items[0]]);
    const rejected = act(race.tasks[addon.name], "ADDON_COMPLETE", { expected: 409 });
    await delay(150);
    await raceDb.commit();
    await rejected;
    assert.equal((await row(race.tasks[addon.name])).status, "WAITING");
  } finally {
    await raceDb.rollback();
    await raceDb.end();
  }

  if (process.argv.includes("--browser")) {
    const otherWins = await fixture([addon]);
    const removed = await fixture([addon]);
    const ended = await fixture([addon]);
    const browserCookie = firstCookie;
    await withPromotionChrome({ base, cookie: browserCookie }, async ({ navigate, wait, evaluate, click }) => {
      const control = task => `document.querySelector('[data-kds-status-task="${task.taskId}"]')`;
      const waiting = task => `${control(task)}?.textContent.includes("대기중")`;
      const ready = async () => {
        await wait(waiting(addonTask), "waiting add-on is rendered");
        await evaluate(`(() => {
          const original = window.fetch.bind(window);
          window.addonRequests = [];
          window.fetch = (url, init) => {
            if (typeof url === "string" && url.startsWith("/api/kitchen/tasks/") &&
                JSON.parse(init?.body ?? "{}").action === "ADDON_COMPLETE") {
              window.addonRequests.push({ url, ms: performance.now() });
              if (window.failAddon) return Promise.resolve(Response.json({success:false,message:"검증용 완료 실패"}, {status:503}));
              if (window.holdAddon) return new Promise(resolve => { window.releaseAddon = () => resolve(original(url, init)); });
            }
            return original(url, init);
          };
        })()`);
      };
      const start = async task => {
        await wait(waiting(task), "waiting task before click");
        await evaluate(`(() => { window.addonStartedAt = performance.now(); ${control(task)}.click(); })()`);
        await wait(`${control(task)}?.textContent.startsWith("3") && ${control(task)}?.textContent.includes("눌러 취소")`, "3-second countdown shown");
      };
      const requests = () => evaluate("window.addonRequests.length");
      await navigate("/tdkkds");
      await ready();
      await start(addonTask);
      assert.equal(await requests(), 0);
      assert.equal((await row(addonTask)).status, "WAITING");
      await click(control(addonTask));
      await wait(waiting(addonTask), "cancel restores waiting");
      await delay(3200);
      assert.equal(await requests(), 0);
      assert.equal((await row(addonTask)).status, "WAITING");

      await start(addonTask);
      const shop = '[...document.querySelectorAll("button")].find(b => b.textContent.trim().startsWith("매장 "))';
      const kitchen = '[...document.querySelectorAll("button")].find(b => b.textContent.trim().startsWith("주방 "))';
      await click(shop);
      await delay(3200);
      assert.equal(await requests(), 0);
      await click(kitchen);
      await start(addonTask);
      await evaluate("location.reload()");
      await wait("!window.addonRequests && document.readyState === 'complete'", "reload drops local operation");
      await ready();
      await delay(3200);
      assert.equal(await requests(), 0);
      assert.equal((await row(addonTask)).status, "WAITING");

      await evaluate(`(() => { const b = ${control(addonTask)}; b.click(); b.click(); b.click(); b.click(); })()`);
      await wait(waiting(addonTask), "rapid even clicks cancel without leaving a timer");
      await delay(3200);
      assert.equal(await requests(), 0);
      await evaluate("window.failAddon = true");
      await start(addonTask);
      await wait('document.body.textContent.includes("검증용 완료 실패")', "failed completion refreshes waiting task");
      assert.equal((await row(addonTask)).status, "WAITING");
      await wait(waiting(addonTask), "retry remains available");
      await evaluate("window.failAddon = false");

      for (const [scenario, mutate] of [[otherWins, f => act(f.tasks[addon.name], "ADDON_COMPLETE", { cookie: otherCookie })], [removed, cancelItem], [ended, closeVisit]]) {
        // Anchor the click just after a refresh so the next poll occurs within the countdown.
        const task = scenario.tasks[addon.name];
        await evaluate(`(() => {
          const original = window.fetch.bind(window);
          window.sawKdsPoll = false;
          window.fetch = (url, init) => original(url, init).then(response => {
            if (url === "/api/kitchen") window.sawKdsPoll = true;
            return response;
          });
        })()`);
        await wait("window.sawKdsPoll", "observe real KDS poll");
        const before = await requests();
        await start(task);
        await mutate(scenario);
        await delay(3300);
        assert.equal(await requests(), before);
        const expected = scenario === otherWins ? "DONE" : "WAITING";
        assert.equal((await row(task)).status, expected);
      }
      await evaluate("window.holdAddon = true");
      await start(addonTask);
      await wait("typeof window.releaseAddon === 'function'", "dispatch only when countdown expires");
      const elapsed = await evaluate("window.addonRequests.at(-1).ms - window.addonStartedAt");
      assert.ok(elapsed >= 3000, `completion sent too early: ${elapsed}ms`);
      const count = await requests();
      assert.equal(await evaluate(`${control(addonTask)}.disabled`), true);
      await evaluate(`${control(addonTask)}.click(); window.releaseAddon()`);
      await wait(`!${control(addonTask)} || ${control(addonTask)}.textContent.includes("조리완료")`, "successful completion no longer appears as waiting");
      assert.equal(await requests(), count);
      assert.equal((await row(addonTask)).status, "DONE");
      assert.equal((await row(addonTask)).cooking_started_at_ms, null);
      assert.equal((await row(potTask)).status, "WAITING");
      assert.equal((await row(soloTask)).status, "WAITING");
    });
    console.log("PASS Chrome: 3s timing, cancellation, retry, rapid clicks, failure, poll, reload, section leave and in-flight guard");
  } else {
    await act(addonTask, "ADDON_COMPLETE");
  }

  const batch = await api(`/api/kitchen/tables/${mixed.sessionId}/start`, { body: { action: "START" } });
  assert.deepEqual(batch.data.taskIds.slice().sort((a, b) => a - b), [potTask.taskId, soloTask.taskId].sort((a, b) => a - b));
  for (const task of [potTask, soloTask]) assert.equal((await row(task)).status, "COOKING");
  await delay((batch.data.startUndoWindowMs ?? 5000) + 50);
  const cookingSolo = await state(soloTask);
  const requested = await act(cookingSolo, "REQUEST_COMPLETION");
  await act(cookingSolo, "CANCEL_COMPLETION", { expectedRequestAtMs: requested.data.requestedAtMs });
  assert.equal((await row(soloTask)).status, "COOKING");
  const cookingPot = await state(potTask);
  const potRequest = await act(cookingPot, "REQUEST_COMPLETION");
  await delay(potRequest.data.completionCountdownSeconds * 1000 + 50);
  const finalized = await act(cookingPot, "FINALIZE_COMPLETION", { expectedRequestAtMs: potRequest.data.requestedAtMs });
  assert.equal(finalized.data.completed, true);
  assert.equal((await row(potTask)).status, "DONE");
  console.log("PASS API/DB: authorization, type protection, two KDS sessions, cancelled/closed rows, visit lock race and existing table/pot/solo transitions");
  if (process.argv.includes("--pot-controls")) await verifyPotControls({ base, api, act, menu, fixture, state, row,
    closeVisit, cancelItem, otherCookie, firstCookie, browser: process.argv.includes("--browser") });
  if (process.argv.includes("--table-controls")) await verifyTableControls({ base, api, act, menu, fixture, state, row,
    closeVisit, cancelItem, otherCookie, firstCookie, openOrderReaders, browser: process.argv.includes("--browser") });
} finally {
  try {
    for (const orderId of orders) {
      await query("DELETE FROM kds_tasks WHERE order_id=?", [orderId]);
      await query("DELETE FROM order_items WHERE order_id=?", [orderId]);
      await query("DELETE FROM orders WHERE order_id=?", [orderId]);
    }
    for (const qrSessionId of qrSessions) await query("DELETE FROM qr_sessions WHERE qr_session_id=?", [qrSessionId]);
    for (const sessionId of sessions) await query("DELETE FROM table_sessions WHERE session_id=?", [sessionId]);
    for (const { tableId, tableName } of tables) await query("DELETE FROM dining_tables WHERE table_id=? AND table_no=?", [tableId, tableName]);
    for (const id of menus) await query("DELETE FROM menus WHERE menu_id=? AND LEFT(menu_code,?)=?", [id, tag.length, tag]);
    for (const { sessionId, trustId } of credentials) {
      if (sessionId) await query("DELETE FROM staff_sessions WHERE staff_session_id=?", [sessionId]);
      await query("DELETE FROM program_trust_tokens WHERE token_id=?", [trustId]);
    }
    if (staffId) await query("DELETE FROM staff WHERE staff_id=? AND staff_code=?", [staffId, tag]);
    console.log("PASS fixture cleanup");
  } finally {
    await db.end();
  }
}
