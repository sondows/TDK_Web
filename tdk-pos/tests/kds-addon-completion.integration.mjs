import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";
import { verifyPotControls } from "./kds-pot-controls.mjs";
import { verifyTableControls } from "./kds-table-controls.mjs";
import { verifyRealTofu } from "./kds-real-tofu.mjs";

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
const normalizeSettings = rows => rows.map(row => [row.setting_key, row.setting_value]).sort((a, b) => a[0].localeCompare(b[0]));
const tag = "ZZKDS" + randomBytes(5).toString("hex");
const hash = value => createHash("sha256").update(value).digest("hex");
const tables = [], sessions = [], orders = [], menus = [], credentials = [], qrSessions = [];
let staffId, firstCookie, otherCookie;
let suiteBundleSettings = null;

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

async function fixture(menuIds, existingSessionId, expectedStatus = "WAITING", options = {}) {
  let sessionId = existingSessionId;
  if (!sessionId) {
    const tableName = tag + tables.length;
    const existingTable = options.physicalTableNo === undefined ? null : await first("SELECT table_id FROM dining_tables WHERE table_no=?", [options.physicalTableNo]);
    const displayNumber = options.physicalTableNo ?? tableName;
    const tableId = existingTable?.table_id ?? await insert("INSERT INTO dining_tables (table_no,capacity,is_active) VALUES (?,4,1)", [displayNumber]);
    if (!existingTable) tables.push({ tableName: displayNumber, tableId });
    sessionId = await insert("INSERT INTO table_sessions (table_id,status,person_count) VALUES (?,'OPEN',2)", [tableId]);
    sessions.push(sessionId);
  }
  // A concurrent KDS poll must never see the order before all its items exist.
  let orderId;
  const items = [];
  await db.beginTransaction();
  try {
    orderId = await insert("INSERT INTO orders (session_id,order_type,status) VALUES (?,'POS','ACCEPTED')", [sessionId]);
    if (options.outsideBundle) await query("UPDATE orders SET ordered_at=DATE_ADD(NOW(), INTERVAL ? MINUTE),accepted_at=NULL WHERE order_id=?", [options.outsideBundleMinutes ?? 4, orderId]);
    for (const menu of menuIds) items.push(await insert(`INSERT INTO order_items (order_id,menu_id,item_name,qty,unit_price,total_amount)
      VALUES (?,?,?,?,1000,?)`, [orderId, menu.id, menu.name, menu.qty ?? 1, 1000 * (menu.qty ?? 1)]));
    await db.commit();
    orders.push(orderId);
  } catch (error) {
    await db.rollback();
    throw error;
  }
  if (options.deferKdsRead) return { sessionId, orderId, items };
  const { data } = await api("/api/kitchen");
  const tasks = data.tasks.filter(task => task.orderId === orderId);
  assert.equal(tasks.length, options.expectedTaskCount ?? menuIds.length);
  if (expectedStatus !== null) assert.ok(tasks.every(task => task.status === expectedStatus));
  return { sessionId, orderId, tableId: tasks[0].tableId, items, tasks: Object.fromEntries(tasks.flatMap(task => task.items.filter(item => item.kind !== "COMPONENT").map(item => [item.name, task]))) };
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
  if (process.argv.includes("--pot-controls") || process.argv.includes("--table-controls") || process.argv.includes("--real-tofu") || process.argv.includes("--box-palettes") || process.argv.includes("--start-response") || process.argv.includes("--bundle-parsing")) {
    const keys = ["kds_order_bundle_enabled", "kds_order_bundle_minutes"];
    suiteBundleSettings = await query("SELECT setting_key,setting_value FROM system_settings WHERE setting_key IN (?,?)", keys);
    for (const [key, value] of [[keys[0], "1"], [keys[1], "3"]]) {
      await query("INSERT INTO system_settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)", [key, value]);
    }
  }
  staffId = await insert(`INSERT INTO staff (staff_code,admin_login_id,name,employee_pin_hash,role,is_active,kds_enabled,pos_enabled,hos_enabled)
    VALUES (?,?,?,'fixture-pin-is-not-used','STAFF',1,1,1,1)`, [tag, tag.toLowerCase(), tag]);
  firstCookie = await login();
  otherCookie = await login();
  const category = await first("SELECT category_id FROM menu_categories WHERE is_active=1 ORDER BY category_id LIMIT 1");
  const menu = async (label, kind, simple, postCookTimer = 0, completionTimer = 0) => {
    const name = `${label} ${tag}`;
    const id = await insert(`INSERT INTO menus (menu_code,pos_name,category_id,price,is_active,kds_visible,kds_kind,kds_group_key,kds_simple_cook,kds_post_cook_timer,kds_completion_timer)
      VALUES (?,?,?,1000,1,1,?,?,?,?,?)`, [tag + menus.length, name, category.category_id, kind, kind === "POT" ? tag + menus.length : null, simple, postCookTimer, completionTimer]);
    menus.push(id);
    return { id, name };
  };
  if (process.argv.includes("--order-races")) {
    const { verifyOrderRaces } = await import("./tdkon-order-races.mjs");
    await verifyOrderRaces({ base, api, menu, fixture, query, login, firstCookie, otherCookie, trackOrder: id => orders.push(id) });
  } else if (process.argv.includes("--full-e2e")) {
    const { verifyOrderKdsE2e } = await import("./tdkon-order-kds-e2e.mjs");
    await verifyOrderKdsE2e({ base, api, menu, query, login, staffId, firstCookie, otherCookie });
  } else if (process.argv.includes("--immediate-diagnostics")) {
    const { verifyImmediateDiagnostics } = await import("./kds-immediate-diagnostics.mjs");
    await verifyImmediateDiagnostics({ base, api, menu, fixture, state, row, query, firstCookie, otherCookie });
  } else if (process.argv.includes("--stage1-closeout")) {
    const { verifyStage1Closeout } = await import("./kds-stage1-closeout.mjs");
    await verifyStage1Closeout({ base, api, menu, fixture, state, row, query, firstCookie, otherCookie });
  } else if (process.argv.includes("--bundle-parsing")) {
    const { verifyOrderBundleParsing } = await import("./kds-order-bundle-parsing.mjs");
    await verifyOrderBundleParsing({ base, api, menu, fixture, query, firstCookie });
  } else if (process.argv.includes("--start-response")) {
    const { verifyStartResponse } = await import("./kds-start-response.mjs");
    await verifyStartResponse({ base, api, menu, fixture, state, row, query, firstCookie });
  } else if (process.argv.includes("--tab-counts")) {
    const { verifyTabTableCounts } = await import("./kds-tab-counts.mjs");
    await verifyTabTableCounts({ base, api, act, menu, fixture, state, row, firstCookie, closeVisit });
  } else if (process.argv.includes("--box-palettes")) {
    const { verifyBoxPalettes } = await import("./kds-box-palettes.mjs");
    await verifyBoxPalettes({ base, api, act, menu, fixture, state, row, query, firstCookie, otherCookie });
  } else if (process.argv.includes("--completion-policy")) {
    const { verifyCompletionPolicy } = await import("./kds-completion-policy.mjs");
    await verifyCompletionPolicy({ base, api, act, menu, fixture, state, row, query, firstCookie });
  } else if (process.argv.includes("--completed-colors")) {
    const { verifyCompletedColors } = await import("./kds-completed-colors.mjs");
    await verifyCompletedColors({ base, api, act, menu, fixture, state, row, firstCookie });
  } else {
  const addon = await menu("두부추가 (150g)", "ADDON", 1);
  const beanSprout = await menu("콩나물추가 (150g)", "ADDON", 1);
  const stew = await menu("흑돼지김치찌개", "POT", 0);
  const solo = await menu("계란말이", "SOLO", 0);
  const plainAddon = await menu("찌개첨가", "ADDON", 0);
  // Isolated test settings are restored even if an assertion fails.
  const bundleKeys = ["kds_order_bundle_enabled", "kds_order_bundle_minutes"];
  const savedBundleSettings = await query("SELECT setting_key,setting_value FROM system_settings WHERE setting_key IN (?,?)", bundleKeys);
  try {
    for (const [key, value] of [[bundleKeys[0], "1"], [bundleKeys[1], "3"]]) {
      await query("INSERT INTO system_settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)", [key, value]);
    }
    const firstVisit = await fixture([stew]);
    const secondSession = await insert("INSERT INTO table_sessions (table_id,status,person_count) VALUES (?,'OPEN',2)", [firstVisit.tableId]);
    sessions.push(secondSession);
    const otherVisit = await fixture([plainAddon], secondSession);
    const sameVisit = await fixture([plainAddon], firstVisit.sessionId);
    const pot = firstVisit.tasks[stew.name];
    const sameAddon = sameVisit.tasks[plainAddon.name];
    const otherAddon = otherVisit.tasks[plainAddon.name];
    const currentPot = await state(pot);
    const currentSameAddon = await state(sameAddon);
    const currentOtherAddon = await state(otherAddon);
    assert.ok(currentPot.cookingWindowKey, "server provides a cooking window for an enabled bundle");
    assert.equal(currentSameAddon.cookingWindowKey, currentPot.cookingWindowKey, "same visit uses the same cooking window");
    assert.notEqual(currentOtherAddon.cookingWindowKey, currentPot.cookingWindowKey, "another visit has a different cooking window");
    await act(pot, "MENU");
    assert.equal((await row(pot)).status, "COOKING");
    assert.equal((await row(sameAddon)).status, "COOKING", "same-session add-on follows pot start");
    assert.equal((await row(otherAddon)).status, "WAITING", "another session is not started");
    await delay(5100);
    const cooking = await state(pot);
    const pending = await act(cooking, "REQUEST_COMPLETION");
    await act(cooking, "CANCEL_COMPLETION", { expectedRequestAtMs: pending.data.requestedAtMs });
    assert.equal((await row(sameAddon)).status, "COOKING");
    assert.equal((await row(otherAddon)).status, "WAITING", "another session is not changed by cancellation");
    const current = await state(pot);
    const completion = await act(current, "REQUEST_COMPLETION");
    await delay(completion.data.completionCountdownSeconds * 1000 + 100);
    await act(current, "FINALIZE_COMPLETION", { expectedRequestAtMs: completion.data.requestedAtMs });
    assert.equal((await row(sameAddon)).status, "DONE", "same-session add-on follows completion");
    assert.equal((await row(otherAddon)).status, "WAITING", "another session is not completed");
    console.log("PASS API/DB: same-session add-on follows start, cancellation and completion; other session stays waiting");
  } finally {
    for (const key of bundleKeys) {
      const saved = savedBundleSettings.find(setting => setting.setting_key === key);
      if (saved) await query("UPDATE system_settings SET setting_value=? WHERE setting_key=?", [saved.setting_value, key]);
      else await query("DELETE FROM system_settings WHERE setting_key=?", [key]);
    }
    assert.deepEqual(normalizeSettings(await query("SELECT setting_key,setting_value FROM system_settings WHERE setting_key IN (?,?)", bundleKeys)),
      normalizeSettings(savedBundleSettings), "nested bundle settings are restored");
  }
  const mixed = await fixture([stew, solo]);
  const addonTask = (await fixture([addon])).tasks[addon.name];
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
    const menuTofu = (await fixture([addon])).tasks[addon.name];
    const menuBeanSprout = (await fixture([beanSprout])).tasks[beanSprout.name];
    const browserCookie = firstCookie;
    await withPromotionChrome({ base, cookie: browserCookie }, async ({ navigate, wait, evaluate, click }) => {
      const control = task => `document.querySelector('[data-kds-status-task="${task.taskId}"]')`;
      const center = task => `document.querySelector('[data-kds-menu-task="${task.taskId}"]')`;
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
        await wait(`${control(task)}?.textContent.startsWith("3") && ${control(task)}?.lastElementChild?.textContent === "완료중"`, "3-second countdown shown");
        assert.equal(await evaluate(`getComputedStyle(${control(task)}.lastElementChild).whiteSpace`), "nowrap");
      };
      const requests = () => evaluate("window.addonRequests.length");
      await navigate("/tdkkds");
      await ready();
      const startFromMenu = async task => {
        await wait(`${center(task)} && ${waiting(task)}`, "waiting independent ADDON before menu click");
        await click(center(task));
        await wait(`${control(task)}?.textContent.startsWith("3") && ${control(task)}?.lastElementChild?.textContent === "완료중"`, "menu click shows 3-second countdown");
        assert.ok(["rgb(109, 40, 217)", "rgb(196, 181, 253)"].includes(await evaluate(`getComputedStyle(${control(task)}).backgroundColor`)));
      };
      const beforeMenuCompletion = await requests();
      await startFromMenu(menuTofu);
      assert.equal((await row(menuTofu)).status, "WAITING");
      await wait(`${control(menuTofu)}?.textContent.startsWith("2")`, "menu click shows 2-second countdown");
      await wait(`${control(menuTofu)}?.textContent.startsWith("1")`, "menu click shows 1-second countdown");
      await wait(`!${control(menuTofu)} || ${control(menuTofu)}.textContent.includes("조리완료")`, "menu click completes ADDON");
      assert.equal((await row(menuTofu)).status, "DONE");
      assert.equal(await requests(), beforeMenuCompletion + 1);
      await startFromMenu(menuBeanSprout);
      await click(control(menuBeanSprout));
      await wait(waiting(menuBeanSprout), "status click cancels menu countdown");
      await delay(3200);
      assert.equal((await row(menuBeanSprout)).status, "WAITING");
      assert.equal(await requests(), beforeMenuCompletion + 1);
      await start(menuBeanSprout);
      await click(center(menuBeanSprout));
      await wait(waiting(menuBeanSprout), "menu click cancels status countdown");
      await delay(3200);
      assert.equal(await requests(), beforeMenuCompletion + 1);
      await evaluate(`(() => { ${center(menuBeanSprout)}.click(); ${control(menuBeanSprout)}.click(); ${center(menuBeanSprout)}.click(); ${control(menuBeanSprout)}.click(); })()`);
      await wait(waiting(menuBeanSprout), "mixed rapid clicks leave no countdown");
      await delay(3200);
      assert.equal(await requests(), beforeMenuCompletion + 1);
      await startFromMenu(menuBeanSprout);
      await wait(`${control(menuBeanSprout)}?.textContent.startsWith("2")`, "bean sprout shows 2-second countdown");
      await wait(`${control(menuBeanSprout)}?.textContent.startsWith("1")`, "bean sprout shows 1-second countdown");
      await wait(`!${control(menuBeanSprout)} || ${control(menuBeanSprout)}.textContent.includes("조리완료")`, "bean sprout menu click completes ADDON");
      assert.equal((await row(menuBeanSprout)).status, "DONE");
      assert.equal(await requests(), beforeMenuCompletion + 2);
      await evaluate("window.addonRequests = []");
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
      await wait(`${control(addonTask)}?.textContent.startsWith("2") && ${control(addonTask)}?.lastElementChild?.textContent === "완료중"`, "2-second countdown shown");
      await wait(`${control(addonTask)}?.textContent.startsWith("1") && ${control(addonTask)}?.lastElementChild?.textContent === "완료중"`, "1-second countdown shown");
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
  if (process.argv.includes("--pot-controls")) await verifyPotControls({ base, api, act, menu, fixture, state, row, query,
    closeVisit, cancelItem, otherCookie, firstCookie, browser: process.argv.includes("--browser") });
  if (process.argv.includes("--table-controls")) await verifyTableControls({ base, api, act, menu, fixture, state, row,
    closeVisit, cancelItem, otherCookie, firstCookie, openOrderReaders, browser: process.argv.includes("--browser") });
  if (process.argv.includes("--real-tofu")) await verifyRealTofu({ base, api, menu, fixture, state, row, query,
    firstCookie, browser: process.argv.includes("--browser") });
  }
} finally {
  try {
    await db.beginTransaction();
    // Serialize cleanup with syncKdsOrders so it cannot recreate tasks while
    // their fixture orders are being deleted.
    await query("SELECT cursor_id FROM kds_sync_cursor WHERE cursor_id=1 FOR UPDATE");
    for (const sessionId of sessions) await query("UPDATE table_sessions SET status='CLOSED' WHERE session_id=?", [sessionId]);
    for (const orderId of orders) {
      await query("DELETE FROM kds_tasks WHERE order_id=?", [orderId]);
      await query("DELETE FROM order_item_options WHERE order_item_id IN (SELECT order_item_id FROM order_items WHERE order_id=?)", [orderId]);
      await query("DELETE FROM order_item_cancellations WHERE order_item_id IN (SELECT order_item_id FROM order_items WHERE order_id=?)", [orderId]);
      await query("DELETE FROM order_items WHERE order_id=? AND parent_order_item_id IS NOT NULL", [orderId]);
      await query("DELETE FROM order_items WHERE order_id=?", [orderId]);
      await query("DELETE FROM orders WHERE order_id=?", [orderId]);
    }
    for (const qrSessionId of qrSessions) await query("DELETE FROM qr_sessions WHERE qr_session_id=?", [qrSessionId]);
    for (const sessionId of sessions) {
      await query("DELETE FROM kds_table_order WHERE session_id=?", [sessionId]);
      await query("DELETE FROM table_sessions WHERE session_id=?", [sessionId]);
    }
    for (const { tableId, tableName } of tables) await query("DELETE FROM dining_tables WHERE table_id=? AND table_no=?", [tableId, tableName]);
    for (const id of menus) await query("DELETE FROM menus WHERE menu_id=? AND LEFT(menu_code,?)=?", [id, tag.length, tag]);
    for (const { sessionId, trustId } of credentials) {
      if (sessionId) await query("DELETE FROM staff_sessions WHERE staff_session_id=?", [sessionId]);
      await query("DELETE FROM program_trust_tokens WHERE token_id=?", [trustId]);
    }
    if (staffId) await query("DELETE FROM staff WHERE staff_id=? AND staff_code=?", [staffId, tag]);
    await db.commit();
    console.log("PASS fixture cleanup");
  } catch (error) {
    await db.rollback();
    throw error;
  } finally {
    try {
      if (suiteBundleSettings !== null) for (const key of ["kds_order_bundle_enabled", "kds_order_bundle_minutes"]) {
        const saved = suiteBundleSettings.find(setting => setting.setting_key === key);
        if (saved) await query("UPDATE system_settings SET setting_value=? WHERE setting_key=?", [saved.setting_value, key]);
        else await query("DELETE FROM system_settings WHERE setting_key=?", [key]);
      }
      if (suiteBundleSettings !== null) {
        const restored = await query("SELECT setting_key,setting_value FROM system_settings WHERE setting_key IN (?,?)", ["kds_order_bundle_enabled", "kds_order_bundle_minutes"]);
        assert.deepEqual(normalizeSettings(restored), normalizeSettings(suiteBundleSettings), "suite bundle settings are restored");
        console.log("PASS bundle settings restoration");
      }
    } finally {
      await db.end();
    }
  }
}
