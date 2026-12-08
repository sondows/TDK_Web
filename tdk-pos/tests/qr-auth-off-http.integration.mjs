import assert from "node:assert/strict";
import { createHash, randomBytes, randomInt, randomUUID, scryptSync } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import { verifyQrOrderingInBrowser } from "./qr-ordering-browser.integration.mjs";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST", "Development DB only");
const base = new URL(process.env.QR_TEST_HTTP_BASE_URL ?? "http://127.0.0.1:3000");
assert.ok(["localhost", "127.0.0.1"].includes(base.hostname));
const db = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST" });
const tag = randomBytes(7).toString("hex");
const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const identifier = Array.from(randomBytes(16), byte => alphabet[byte % alphabet.length]).join("");
const fixture = { table: null, code: null, visit: null, priorVisit: null, cancelledVisit: null, cancellingStaff: null,
  trust: null, staffSession: null, hosTrust: null, hosStaffSession: null,
  adminTrust: null, adminStaffSession: null, kdsTrust: null, kdsStaffSession: null };
const one = async (sql, args = []) => (await db.execute(sql, args))[0][0] ?? null;
const savedSettings = new Map();
const testSettings = new Map();
let initialTvCode;
const call = async (path, { method = "GET", cookie, body } = {}) => {
  const response = await fetch(new URL(path, base), { method, cache: "no-store", redirect: "manual",
    headers: { ...(cookie ? { cookie } : {}), ...(body ? { origin: base.origin, "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, body: response.headers.get("content-type")?.includes("application/json")
    ? await response.json() : null, response };
};
const qrCookie = response => {
  const token = response.headers.get("set-cookie")?.match(/tdkon_qr_session=([^;,]+)/)?.[1];
  assert.ok(token, "QR scan must issue a customer cookie");
  return `tdkon_qr_session=${token}`;
};

async function setSetting(key, value, staffId) {
  if (!savedSettings.has(key)) savedSettings.set(key, await one(
    "SELECT setting_value,updated_at,updated_by_staff_id FROM system_settings WHERE setting_key=?", [key]));
  await db.execute(`INSERT INTO system_settings (setting_key,setting_value,updated_by_staff_id) VALUES (?,?,?)
    ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value),updated_by_staff_id=VALUES(updated_by_staff_id),updated_at=CURRENT_TIMESTAMP`,
  [key, value, staffId]);
  testSettings.set(key, { setting_value: value, updated_by_staff_id: staffId });
}

async function restoreSettings() {
  await db.beginTransaction();
  try {
    for (const [key, testValue] of testSettings) {
      const current = await one("SELECT setting_value,updated_by_staff_id FROM system_settings WHERE setting_key=? FOR UPDATE", [key]);
      assert.deepEqual(current, testValue, `Concurrent edit to ${key}; test restoration stopped`);
      const original = savedSettings.get(key);
      if (original) {
        await db.execute("UPDATE system_settings SET setting_value=?,updated_at=?,updated_by_staff_id=? WHERE setting_key=?",
          [original.setting_value, original.updated_at, original.updated_by_staff_id, key]);
      } else {
        await db.execute("DELETE FROM system_settings WHERE setting_key=?", [key]);
      }
      assert.deepEqual(await one("SELECT setting_value,updated_at,updated_by_staff_id FROM system_settings WHERE setting_key=?", [key]), original);
    }
    await db.commit();
  } catch (error) { await db.rollback(); throw error; }
}

async function cleanup() {
  if (fixture.table === null) return;
  await db.beginTransaction();
  try {
    if (initialTvCode) {
      const current = await one(`SELECT s.issuance_id FROM tv_qr_auth_code_state s JOIN qr_order_auth_attempts a
        ON a.issuance_id=s.issuance_id WHERE s.state_id=1 AND a.table_id=? FOR UPDATE`, [fixture.table]);
      const state = await one("SELECT issuance_id FROM tv_qr_auth_code_state WHERE state_id=1 FOR UPDATE");
      if (current || state?.issuance_id === null) await db.execute(`UPDATE tv_qr_auth_code_state SET issuance_id=?,code=?,issued_at=?,last_requested_at=?,
        expires_at=?,state_version=?,updated_at=? WHERE state_id=1`, [initialTvCode.issuance_id, initialTvCode.code,
        initialTvCode.issued_at, initialTvCode.last_requested_at, initialTvCode.expires_at, initialTvCode.state_version, initialTvCode.updated_at]);
    }
    const [qrOrders] = await db.execute(`SELECT o.qr_order_id,o.accepted_order_id FROM qr_orders o
      JOIN qr_sessions s ON s.qr_session_id=o.qr_session_id WHERE s.table_id=?`, [fixture.table]);
    await db.execute("DELETE FROM qr_order_auth_attempts WHERE table_id=?", [fixture.table]);
    await db.execute("DELETE FROM qr_table_order_claims WHERE table_id=?", [fixture.table]);
    for (const order of qrOrders) {
      await db.execute("DELETE FROM qr_order_item_options WHERE qr_order_item_id IN (SELECT qr_order_item_id FROM qr_order_items WHERE qr_order_id=?)", [order.qr_order_id]);
      await db.execute("DELETE FROM qr_order_items WHERE qr_order_id=?", [order.qr_order_id]);
      await db.execute("DELETE FROM qr_orders WHERE qr_order_id=?", [order.qr_order_id]);
      if (order.accepted_order_id) {
        await db.execute("DELETE FROM kds_tasks WHERE order_id=?", [order.accepted_order_id]);
        await db.execute("DELETE FROM order_item_options WHERE order_item_id IN (SELECT order_item_id FROM order_items WHERE order_id=?)", [order.accepted_order_id]);
        await db.execute("DELETE FROM order_item_cancellations WHERE order_item_id IN (SELECT order_item_id FROM order_items WHERE order_id=?)", [order.accepted_order_id]);
        await db.execute("DELETE FROM order_items WHERE order_id=?", [order.accepted_order_id]);
        await db.execute("DELETE FROM orders WHERE order_id=?", [order.accepted_order_id]);
      }
    }
    await db.execute("DELETE FROM qr_sessions WHERE table_id=?", [fixture.table]);
    await db.execute("DELETE FROM kds_table_order WHERE session_id IN (SELECT session_id FROM table_sessions WHERE table_id=?)", [fixture.table]);
    for (const id of [fixture.visit, fixture.priorVisit, fixture.cancelledVisit]) {
      if (id !== null) await db.execute("DELETE FROM table_sessions WHERE session_id=? AND table_id=?", [id, fixture.table]);
    }
    if (fixture.cancellingStaff !== null) await db.execute("DELETE FROM staff WHERE staff_id=?", [fixture.cancellingStaff]);
    for (const id of [fixture.staffSession, fixture.hosStaffSession, fixture.adminStaffSession,fixture.kdsStaffSession]) if (id !== null) await db.execute("DELETE FROM staff_sessions WHERE staff_session_id=?", [id]);
    for (const id of [fixture.trust, fixture.hosTrust, fixture.adminTrust,fixture.kdsTrust]) if (id !== null) await db.execute("DELETE FROM program_trust_tokens WHERE token_id=?", [id]);
    if (fixture.code !== null) {
      await db.execute("DELETE FROM qr_table_links WHERE qr_code_id=? AND table_id=?", [fixture.code, fixture.table]);
      await db.execute("DELETE FROM audit_logs WHERE entity_type='QR_CODE' AND entity_id=?", [fixture.code]);
      await db.execute("DELETE FROM qr_codes WHERE qr_code_id=? AND identifier=?", [fixture.code, identifier]);
    }
    await db.execute("DELETE FROM dining_tables WHERE table_id=? AND table_no=?", [fixture.table, `ZZOFF${tag}`]);
    await db.commit();
  } catch (error) { await db.rollback(); throw error; }
  assert.equal(Number((await one("SELECT COUNT(*) n FROM dining_tables WHERE table_no=?", [`ZZOFF${tag}`])).n), 0);
}

try {
  assert.equal((await one("SELECT DATABASE() db")).db, "TDK_POS_TEST");
  assert.equal((await call("/api/db-test")).body?.result?.[0]?.database_name, "TDK_POS_TEST");
  const staff = await one(`SELECT staff_id FROM staff WHERE is_active=1 AND pos_enabled=1 AND hos_enabled=1 AND admin_enabled=1
    AND role IN ('OWNER','MANAGER')
    AND employee_pin_hash IS NOT NULL AND staff_code<>'000' ORDER BY staff_id LIMIT 1`);
  assert.ok(staff, "Active POS/HOS test staff required");
  const set = (suffix, value) => setSetting(`qr_order_${suffix}`, value, staff.staff_id);
  await set("time_mode", "MANUAL");
  await set("manual_enabled", "true");
  await set("start_time", "11:00");
  await set("end_time", "21:00");
  await set("auth_enabled", "true");
  fixture.table = Number((await db.execute("INSERT INTO dining_tables (table_no,capacity,is_active) VALUES (?,8,1)", [`ZZOFF${tag}`]))[0].insertId);
  fixture.code = Number((await db.execute("INSERT INTO qr_codes (identifier,management_number,target_type,status,created_by_staff_id) VALUES (?,?,'TABLE_ORDER','IN_USE',?)",
    [identifier, `ZZOM${tag}`, staff.staff_id]))[0].insertId);
  await db.execute("INSERT INTO qr_table_links (qr_code_id,table_id,assigned_by_staff_id) VALUES (?,?,?)", [fixture.code, fixture.table, staff.staff_id]);
  fixture.visit = Number((await db.execute("INSERT INTO table_sessions (table_id,status,session_kind,opened_by_staff_id) VALUES (?,'OPEN','DINE_IN',?)", [fixture.table, staff.staff_id]))[0].insertId);
  const scans = await Promise.all([call(`/tdkqrs/${identifier}`), call(`/tdkqrs/${identifier}`)]);
  for (const scan of scans) assert.equal(new URL(scan.response.headers.get("location"), base).pathname, "/qrorder/order");
  const customers = scans.map(scan => qrCookie(scan.response));
  assert.notEqual(customers[0], customers[1]);
  const before = await call("/api/qr/table-orders", { cookie: customers[1] });
  assert.equal(before.status, 200);
  assert.equal(before.body.canViewCurrentVisitOrders, true);
  assert.equal(before.body.posOrders.length, 0);
  const catalog = (await call("/api/qr/menu-catalog")).body;
  const plainMenus = catalog.menus.filter(item => !item.name.replaceAll(" ", "").includes("공기밥") &&
    !catalog.modifierGroups.some(group => Number(group.menuId) === Number(item.menuId) && (group.isRequired || Number(group.minSelect) > 0)));
  if(process.argv.includes('--kds-e2e')) {
    const available=(await db.execute("SELECT menu_id FROM menus WHERE kds_visible=1 AND kds_kind='SOLO' AND is_active=1"))[0];
    plainMenus.sort((a,b)=>Number(available.some(m=>Number(m.menu_id)===Number(b.menuId)))-Number(available.some(m=>Number(m.menu_id)===Number(a.menuId))));
  }
  const [menu, secondMenu] = plainMenus;
  assert.ok(menu);
  const cart = [{ menuId: Number(menu.menuId), qty: 1, options: [] }];
  const status = (cookie = customers[0]) => call("/api/qr/order-auth", { cookie });
  const postOrder = (cookie, requestId = randomUUID(), authAttemptId) =>
    call("/api/qr/table-orders", { method: "POST", cookie, body: { requestId, cart, authAttemptId } });
  const issue = (cookie, requestId = randomUUID()) =>
    call("/api/qr/order-auth", { method: "POST", cookie, body: { requestId, cart } });
  if (process.argv.includes("--visitor-only")) {
    const token = randomBytes(32).toString("base64url"), trust = randomBytes(32).toString("base64url");
    fixture.hosTrust = Number((await db.execute("INSERT INTO program_trust_tokens (program,token_hash,enrolled_by_staff_id) VALUES ('HOS',?,?)", [createHash("sha256").update(trust).digest("hex"), staff.staff_id]))[0].insertId);
    fixture.hosStaffSession = Number((await db.execute("INSERT INTO staff_sessions (staff_id,trust_token_id,session_token_hash,session_type,status) VALUES (?,?,?,'HOS','ACTIVE')", [staff.staff_id, fixture.hosTrust, createHash("sha256").update(token).digest("hex")]))[0].insertId);
    const hosCookie = `tdk_hos_session=${token}; tdk_hos_trust_${fixture.hosTrust}=${trust}`;
    await set("auth_enabled", "false");
    await db.execute("UPDATE table_sessions SET people_count_source='UNSET' WHERE session_id=?", [fixture.visit]);
    assert.equal((await status()).body.visitorInputAllowed, true);
    for (const visitors of [{ visitorAdultCount: -1, visitorChildCount: 0 }, { visitorAdultCount: 0, visitorChildCount: 0 }, { visitorAdultCount: 1 }]) {
      assert.equal((await call("/api/qr/table-orders", { method: "POST", cookie: customers[0], body: { requestId: randomUUID(), cart, visitors } })).status, 400);
    }
    for (const visitors of [{ visitorAdultCount: 2, visitorChildCount: 0 }, { visitorAdultCount: 2, visitorChildCount: 1 }, { visitorAdultCount: 0, visitorChildCount: 2 }, undefined]) {
      const id = randomUUID();
      const body = { requestId: id, cart, ...(visitors ? { visitors } : {}) };
      const saved = await call("/api/qr/table-orders", { method: "POST", cookie: customers[0], body });
      assert.equal(saved.status, 201, JSON.stringify(saved.body));
      const row = await one("SELECT visitor_adult_count a,visitor_child_count b FROM qr_orders WHERE qr_order_id=?", [saved.body.qrOrderId]);
      assert.deepEqual([row.a, row.b], visitors ? [visitors.visitorAdultCount, visitors.visitorChildCount] : [null, null]);
      const queue = await call("/api/pos/qr-table-orders", { cookie: hosCookie });
      assert.equal(queue.status, 200, JSON.stringify(queue.body));
      const shown = queue.body.orders.find(order => order.qrOrderId === saved.body.qrOrderId);
      assert.deepEqual([shown.people.adult, shown.people.child], visitors ? [visitors.visitorAdultCount, visitors.visitorChildCount] : [null, null]);
      const history = await call(`/api/qr/staff-order-history?tableId=${fixture.table}`, { cookie: hosCookie });
      assert.equal(history.status, 200, JSON.stringify(history.body));
      const detail = history.body.orders.find(order => order.qrOrderId === saved.body.qrOrderId);
      assert.deepEqual([detail.visitorAdultCount, detail.visitorChildCount], visitors ? [visitors.visitorAdultCount, visitors.visitorChildCount] : [null, null]);
      const notifications = await call("/api/qr/staff-order-notifications?afterId=0", { cookie: hosCookie });
      assert.equal(notifications.status, 200, JSON.stringify(notifications.body));
      const table = notifications.body.qrOrderTables.find(item => item.tableId === fixture.table);
      assert.deepEqual([table.adultCount, table.babyCount], visitors ? [visitors.visitorAdultCount, visitors.visitorChildCount] : [null, null]);
      if (visitors?.visitorAdultCount === 2 && visitors?.visitorChildCount === 0) {
        await db.execute("UPDATE table_sessions SET person_count=0,baby_count=0,people_count_source='STAFF' WHERE session_id=?", [fixture.visit]);
        const staffQueue = await call("/api/pos/qr-table-orders", { cookie: hosCookie });
        const staffOrder = staffQueue.body.orders.find(order => order.qrOrderId === saved.body.qrOrderId);
        assert.deepEqual(staffOrder.people, { adult: 0, child: 0, source: "STAFF", origin: "CONFIRMED" });
        const staffList = await call("/api/qr/staff-order-notifications?afterId=0", { cookie: hosCookie });
        const staffTable = staffList.body.qrOrderTables.find(item => item.tableId === fixture.table);
        assert.deepEqual([staffTable.adultCount, staffTable.babyCount], [0, 0]);
        await db.execute("UPDATE table_sessions SET people_count_source='UNSET' WHERE session_id=?", [fixture.visit]);
      }
      assert.equal((await call("/api/qr/table-orders", { method: "POST", cookie: customers[0], body })).body.duplicate, true);
      if (visitors) assert.equal((await call("/api/qr/table-orders", { method: "POST", cookie: customers[0], body: { ...body, visitors: { visitorAdultCount: 9, visitorChildCount: 0 } } })).status, 409);
      assert.equal((await status()).body.visitorInputAllowed, false);
      await db.execute("DELETE FROM qr_table_order_claims WHERE table_id=? AND first_qr_order_id=?", [fixture.table, saved.body.qrOrderId]);
      await db.execute("UPDATE qr_orders SET status='REJECTED' WHERE qr_order_id=? AND status='PENDING'", [saved.body.qrOrderId]);
    }
    const visit = await one("SELECT person_count,baby_count,people_count_source FROM table_sessions WHERE session_id=?", [fixture.visit]);
    assert.deepEqual([visit.person_count, visit.baby_count, visit.people_count_source], [0, 0, "UNSET"]);
    for (const source of ["STAFF", "QR", null]) {
      await db.execute("UPDATE table_sessions SET people_count_source=? WHERE session_id=?", [source, fixture.visit]);
      assert.equal((await status()).body.visitorInputAllowed, false);
      assert.equal((await call("/api/qr/table-orders", { method: "POST", cookie: customers[0], body: { requestId: randomUUID(), cart, visitors: { visitorAdultCount: 2, visitorChildCount: 0 } } })).status, 409);
    }
    console.log("PASS visitor API validation, persistence, retries and unchanged visit");
    throw new Error("VISITOR_ONLY_COMPLETED");
  }
  fixture.priorVisit = Number((await db.execute(`INSERT INTO table_sessions
    (table_id,status,session_kind,opened_by_staff_id,closed_at) VALUES (?,'CANCELLED','DINE_IN',?,NOW())`,
  [fixture.table, staff.staff_id]))[0].insertId);
  const oldCustomer = Number((await db.execute(`INSERT INTO qr_sessions (session_id,table_id,token_hash,status,closed_at)
    VALUES (?,?,?,'CLOSED',NOW())`, [fixture.priorVisit, fixture.table, randomBytes(32).toString("hex")]))[0].insertId);
  const oldOrder = Number((await db.execute("INSERT INTO qr_orders (qr_session_id,status) VALUES (?,'ACCEPTED')",
    [oldCustomer]))[0].insertId);
  const seedCancelledClaim = () => db.execute(`INSERT INTO qr_table_order_claims
    (table_id,representative_qr_session_id,first_qr_order_id,table_session_id,state,confirmed_at)
    VALUES (?,?,?,?,'CONFIRMED',NOW())`, [fixture.table, oldCustomer, oldOrder, fixture.priorVisit]);
  const readClaim = () => one("SELECT first_qr_order_id FROM qr_table_order_claims WHERE table_id=?", [fixture.table]);
  await seedCancelledClaim();
  const afterCancellation = (await status()).body;
  assert.equal(afterCancellation.availability.allowed, true);
  assert.equal(afterCancellation.authUnavailable, false);
  assert.equal(Number((await readClaim()).first_qr_order_id), oldOrder, "Status GET must stay read only");
  assert.equal(afterCancellation.representativeState, "NO_REPRESENTATIVE", "Cancelled visit must not block the new cart");
  // Exercise the same time policy in both modes before creating any authentication proof.
  const assertTimePolicy = async (allowed, reason) => {
    for (const authEnabled of [false, true]) {
      await set("auth_enabled", String(authEnabled));
      const current = (await status()).body;
      assert.equal(current.authEnabled, authEnabled);
      assert.equal(current.availability.allowed, allowed);
      assert.equal(current.availability.reason, reason);
      if (!allowed) assert.equal((await postOrder(customers[0])).body.code, "QR_ORDERING_CLOSED");
    }
  };
  assert.equal((await status()).body.authEnabled, true);
  const requestId = randomUUID();
  await set("manual_enabled", "false");
  await assertTimePolicy(false, "MANUAL_DISABLED");
  assert.equal((await postOrder(customers[0], requestId)).body.code, "QR_ORDERING_CLOSED");
  assert.equal((await issue(customers[0])).body.code, "QR_ORDERING_CLOSED");
  assert.equal(await one("SELECT qr_order_id FROM qr_orders WHERE client_request_id=?", [requestId]), null);
  assert.equal(Number((await readClaim()).first_qr_order_id), oldOrder, "Closed policy must not change the old claim");
  assert.equal((await call("/api/qr/menu-catalog", { cookie: customers[0] })).status, 200);
  assert.equal((await call("/api/qr/table-orders", { cookie: customers[1] })).body.canViewCurrentVisitOrders, true);
  const closedPage = await call("/qrorder/order", { cookie: customers[0] });
  assert.equal(closedPage.status, 200);
  assert.match(await closedPage.response.text(), /현재 QR 주문을 이용할 수 없습니다/);
  await set("manual_enabled", "true");
  await assertTimePolicy(true, null);
  assert.equal((await postOrder(customers[0], requestId)).body.code, "AUTH_REQUIRED");

  const policyNow = process.env.QR_TEST_POLICY_TIME ? Date.parse(process.env.QR_TEST_POLICY_TIME) : Date.now();
  const localNow = new Date(policyNow + 9 * 60 * 60 * 1000).toISOString();
  const today = localNow.slice(0, 10);
  const nowMinute = Number(localNow.slice(11, 13)) * 60 + Number(localNow.slice(14, 16));
  const clock = minutes => new Date(((minutes + 1440) % 1440) * 60_000).toISOString().slice(11, 16);
  await set("start_time", clock(nowMinute - 15));
  await set("end_time", clock(nowMinute + 15));
  await set("time_mode", "SCHEDULED");
  await assertTimePolicy(true, null);
  await set("start_time", clock(nowMinute + 5));
  await assertTimePolicy(false, "OUTSIDE_SCHEDULE");
  assert.equal((await postOrder(customers[0], requestId)).body.code, "QR_ORDERING_CLOSED");
  await set("start_time", clock(nowMinute + 15));
  assert.equal((await status()).body.availability.reason, "SETTINGS_INVALID");
  assert.equal((await postOrder(customers[0], requestId)).body.code, "QR_ORDERING_UNAVAILABLE");
  await set("start_time", "11:00");
  await set("end_time", "21:00");

  const specialKey = `qr_business_special_${today}`;
  await setSetting(specialKey, JSON.stringify({ a: 1 }), staff.staff_id);
  await setSetting("qr_business_today_override", "null", staff.staff_id);
  await set("time_mode", "BUSINESS_HOURS");
  await assertTimePolicy(true, null);
  if (nowMinute < 1435) {
    await setSetting(specialKey, JSON.stringify({ a: 1, b: [clock(Math.max(0, nowMinute - 5)), clock(nowMinute + 5)] }), staff.staff_id);
    await assertTimePolicy(false, "BUSINESS_BREAK");
    assert.equal((await postOrder(customers[0], requestId)).body.code, "QR_ORDERING_CLOSED");
  }
  const closeKey = `qr_business_closure_${tag}`;
  await setSetting(closeKey, JSON.stringify({ startDate: today, endDate: today, reason: "Test closure" }), staff.staff_id);
  await assertTimePolicy(false, "BUSINESS_HOLIDAY");
  await set("time_mode", "MANUAL");
  await assertTimePolicy(true, null);
  const trustToken = randomBytes(32).toString("base64url");
  const posToken = randomBytes(32).toString("base64url");
  fixture.trust = Number((await db.execute("INSERT INTO program_trust_tokens (program,token_hash,enrolled_by_staff_id) VALUES ('POS',?,?)",
    [createHash("sha256").update(trustToken).digest("hex"), staff.staff_id]))[0].insertId);
  fixture.staffSession = Number((await db.execute("INSERT INTO staff_sessions (staff_id,trust_token_id,session_token_hash,session_type,status) VALUES (?,?,?,'POS','ACTIVE')",
    [staff.staff_id, fixture.trust, createHash("sha256").update(posToken).digest("hex")]))[0].insertId);
  const posCookie = `tdk_pos_session=${posToken}; tdk_pos_trust_${fixture.trust}=${trustToken}`;
  const hosTrustToken = randomBytes(32).toString("base64url");
  const hosToken = randomBytes(32).toString("base64url");
  fixture.hosTrust = Number((await db.execute("INSERT INTO program_trust_tokens (program,token_hash,enrolled_by_staff_id) VALUES ('HOS',?,?)",
    [createHash("sha256").update(hosTrustToken).digest("hex"), staff.staff_id]))[0].insertId);
  fixture.hosStaffSession = Number((await db.execute("INSERT INTO staff_sessions (staff_id,trust_token_id,session_token_hash,session_type,status) VALUES (?,?,?,'HOS','ACTIVE')",
    [staff.staff_id, fixture.hosTrust, createHash("sha256").update(hosToken).digest("hex")]))[0].insertId);
  const hosCookie = `tdk_hos_session=${hosToken}; tdk_hos_trust_${fixture.hosTrust}=${hosTrustToken}`;
  const adminTrustToken = randomBytes(32).toString("base64url");
  const adminToken = `admin.${randomBytes(32).toString("base64url")}`;
  fixture.adminTrust = Number((await db.execute("INSERT INTO program_trust_tokens (program,token_hash,enrolled_by_staff_id) VALUES ('ADM',?,?)",
    [createHash("sha256").update(adminTrustToken).digest("hex"), staff.staff_id]))[0].insertId);
  fixture.adminStaffSession = Number((await db.execute("INSERT INTO staff_sessions (staff_id,trust_token_id,session_token_hash,session_type,status) VALUES (?,?,?,'ADMIN','ACTIVE')",
    [staff.staff_id, fixture.adminTrust, createHash("sha256").update(adminToken).digest("hex")]))[0].insertId);
  const adminCookie = `tdk_admin_session=${adminToken}; tdk_adm_trust_${fixture.adminTrust}=${adminTrustToken}`;
  const adminPath = "/api/admin/qr-order-settings";
  const defaults = { timeMode: "MANUAL", manualEnabled: true, startTime: "11:00", endTime: "21:00", authEnabled: true };
  const save = async settings => {
    const result = await call(adminPath, { method: "PUT", cookie: adminCookie, body: settings });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.deepEqual(result.body.settings, settings);
    for (const [key, value] of Object.entries({ time_mode: settings.timeMode, manual_enabled: settings.manualEnabled,
      start_time: settings.startTime, end_time: settings.endTime, auth_enabled: settings.authEnabled })) {
      testSettings.set(`qr_order_${key}`, { setting_value: String(value), updated_by_staff_id: staff.staff_id });
    }
  };
  assert.equal((await call(adminPath)).status, 403);
  assert.equal((await call(adminPath, { method: "PUT", cookie: adminCookie, body: { ...defaults, authEnabled: "false" } })).status, 400);
  assert.equal((await call(adminPath, { method: "PUT", cookie: adminCookie, body: { ...defaults, endTime: defaults.startTime } })).status, 400);
  assert.deepEqual((await call(adminPath, { cookie: adminCookie })).body.settings, defaults);
  await db.execute("DELETE FROM system_settings WHERE setting_key='qr_order_auth_enabled'");
  testSettings.set("qr_order_auth_enabled", null);
  assert.equal((await status()).body.authEnabled, true);
  assert.equal((await postOrder(customers[0], requestId)).body.code, "AUTH_REQUIRED");
  if (!await readClaim()) await seedCancelledClaim();
  await save(defaults);

  if (process.argv.includes("--edited-approval-only")) {
    await save({ ...defaults, authEnabled: false });
    await db.execute("UPDATE table_sessions SET person_count=0,baby_count=0,people_count_source='UNSET' WHERE session_id=?", [fixture.visit]);
    const submitted = await call("/api/qr/table-orders", { method: "POST", cookie: customers[0], body: {
      requestId: randomUUID(), cart, visitors: { visitorAdultCount: 1, visitorChildCount: 0 } } });
    assert.equal(submitted.status, 201, JSON.stringify(submitted.body));
    const queue = await call("/api/pos/qr-table-orders", { cookie: hosCookie });
    assert.equal(queue.status, 200, JSON.stringify(queue.body));
    const pending = queue.body.orders.find(order => Number(order.qrOrderId) === Number(submitted.body.qrOrderId));
    assert.ok(pending);
    const originalRows = await db.execute("SELECT qr_order_item_id,qty FROM qr_order_items WHERE qr_order_id=? ORDER BY qr_order_item_id", [submitted.body.qrOrderId]);
    assert.equal(originalRows[0].length, 1);
    const baseline = { sessionId: pending.sessionId, visitorAdultCount: pending.visitorAdultCount,
      visitorChildCount: pending.visitorChildCount, totalAmount: pending.totalAmount,
      people: { origin: pending.people.origin, adult: pending.people.adult, child: pending.people.child },
      items: originalRows[0].map(row => ({ qrOrderItemId: Number(row.qr_order_item_id), qty: Number(row.qty) })) };
    const acceptedQty = Number(originalRows[0][0].qty) + 1;
    const approved = await call("/api/pos/qr-table-orders", { method: "PATCH", cookie: hosCookie, body: {
      qrOrderId: submitted.body.qrOrderId, action: "ACCEPT",
      edit: { baseline, visitors: { adult: 2, child: 0 },
        quantities: baseline.items.map(item => ({ ...item, qty: acceptedQty })) } } });
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    const acceptedRow = await one("SELECT qty,total_amount FROM order_items WHERE order_id=? AND item_type='NORMAL' AND parent_order_item_id IS NULL", [approved.body.acceptedOrderId]);
    assert.equal(Number(acceptedRow.qty), acceptedQty);
    assert.equal(Number(acceptedRow.total_amount), Number(menu.price) * acceptedQty);
    assert.equal(Number((await one("SELECT qty FROM qr_order_items WHERE qr_order_id=?", [submitted.body.qrOrderId])).qty), 1);
    const visit = await one("SELECT person_count,baby_count,people_count_source FROM table_sessions WHERE session_id=?", [fixture.visit]);
    assert.deepEqual([Number(visit.person_count), Number(visit.baby_count), visit.people_count_source], [2, 0, "STAFF"]);
    const history = await call(`/api/qr/staff-order-history?tableId=${fixture.table}`, { cookie: hosCookie });
    assert.equal(history.status, 200, JSON.stringify(history.body));
    const acceptedHistory = history.body.orders.find(order => Number(order.qrOrderId) === Number(submitted.body.qrOrderId));
    assert.deepEqual(acceptedHistory.items.map(item => Number(item.qty)), [acceptedQty]);
    assert.equal(Number(acceptedHistory.totalAmount), Number(menu.price) * acceptedQty);
    console.log("PASS edited approval: final quantity/amount, STAFF visitor source, unchanged original QR item, accepted HOS history");
    throw new Error("EDITED_APPROVAL_ONLY_COMPLETED");
  }

  const priorTvCode = await one("SELECT * FROM tv_qr_auth_code_state WHERE state_id=1");
  assert.equal(priorTvCode?.issuance_id, null, "Refusing to disturb an existing TV authentication number");
  assert.equal(Number((await one(`SELECT COUNT(*) AS n FROM qr_order_auth_attempts
    WHERE state IN ('PENDING','VERIFIED') AND expires_at>CURRENT_TIMESTAMP(3)`)).n), 0,
  "Refusing to change authentication during another active proof");
  initialTvCode = priorTvCode;
  const abandonedRequest = randomUUID();
  const abandoned = await issue(customers[1], abandonedRequest);
  assert.equal(abandoned.status, 201, JSON.stringify(abandoned.body));
  assert.equal(await readClaim(), null, "Authentication issuance must clear the cancelled claim");
  assert.equal((await one("SELECT status FROM qr_orders WHERE qr_order_id=?", [oldOrder])).status, "ACCEPTED");
  const firstCode = (await one("SELECT code FROM tv_qr_auth_code_state WHERE state_id=1")).code;
  const verify = (cookie, attemptId, code) => call("/api/qr/order-auth/verify", { method: "POST", cookie, body: { attemptId, code } });
  assert.equal((await verify(customers[1], abandoned.body.attemptId, firstCode)).body.verified, true);
  await save({ ...defaults, authEnabled: false });
  assert.equal((await status()).body.authEnabled, false);
  assert.equal((await issue(customers[0])).body.code, "QR_AUTH_DISABLED");
  assert.equal((await verify(customers[1], abandoned.body.attemptId, firstCode)).body.code, "QR_AUTH_DISABLED");
  assert.equal((await postOrder(customers[1], abandonedRequest, abandoned.body.attemptId)).body.code, "QR_AUTH_CHANGED");
  for (const [path, cookie] of [["/api/hos/qr-auth-code", hosCookie], ["/api/tdktv/qr-auth-code", adminCookie]]) {
    const read = await call(path, { cookie });
    assert.equal(read.status, 200);
    assert.equal(read.body.code, null);
  }
  await save(defaults);
  assert.equal((await postOrder(customers[1], abandonedRequest)).body.code, "AUTH_REQUIRED");
  assert.equal((await postOrder(customers[1], abandonedRequest, abandoned.body.attemptId)).body.code, "AUTH_REQUIRED");
  assert.equal((await verify(customers[1], abandoned.body.attemptId, firstCode)).body.code, "BLOCKED");
  assert.equal((await issue(customers[1], abandonedRequest)).body.code, "ATTEMPT_NOT_REUSABLE");

  if (process.env.QR_TEST_CHROME) {
    await seedCancelledClaim();
    await verifyQrOrderingInBrowser({ chrome: process.env.QR_TEST_CHROME, base, cookie: customers[0],
      menuNames: [menu.name, secondMenu?.name ?? menu.name],
      setManualEnabled: manualEnabled => save({ ...defaults, manualEnabled }),
      setAuthEnabled: authEnabled => save({ ...defaults, authEnabled }),
      setBusinessHours: () => save({ ...defaults, timeMode: "BUSINESS_HOURS" }),
      setScheduledHours: () => save({ ...defaults, timeMode: "SCHEDULED",
        startTime: clock(nowMinute - 15), endTime: clock(nowMinute + 15) }),
      getCode: async () => (await one("SELECT code FROM tv_qr_auth_code_state WHERE state_id=1")).code,
      expireCode: () => db.execute("UPDATE tv_qr_auth_code_state SET expires_at=CURRENT_TIMESTAMP(3) WHERE state_id=1"),
      rejectPending: async () => {
        const claim = await one("SELECT first_qr_order_id FROM qr_table_order_claims WHERE table_id=? AND state='PENDING'", [fixture.table]);
        assert.ok(claim);
        assert.equal((await call("/api/pos/qr-table-orders", { method: "PATCH", cookie: hosCookie,
          body: { qrOrderId: claim.first_qr_order_id, action: "REJECT" } })).status, 200);
      } });
    console.log("Chrome QR browser PASS: retained cart; live auth mode switches; expired and incorrect code retry; automatic verified and direct OFF submission; quota failure");
  }
  await save({ ...defaults, authEnabled: false });
  await seedCancelledClaim();
  const attemptsBeforeRace = (await one("SELECT COUNT(*) AS n FROM qr_order_auth_attempts WHERE table_id=?", [fixture.table])).n;
  const raced = await Promise.all([postOrder(customers[0], requestId), postOrder(customers[1])]);
  const winner = raced.findIndex(result => result.status === 201);
  assert.ok(winner >= 0, JSON.stringify(raced.map(result => result.body)));
  const submitted = raced[winner];
  assert.equal(raced[1 - winner].body.code, "OTHER_REPRESENTATIVE");
  assert.equal((await one("SELECT COUNT(*) AS n FROM qr_order_auth_attempts WHERE table_id=?", [fixture.table])).n, attemptsBeforeRace);
  assert.equal((await status(customers[winner])).body.representativeState, "OWN_PENDING");
  await save({ ...defaults, manualEnabled: false });
  assert.equal((await one("SELECT status FROM qr_orders WHERE qr_order_id=?", [submitted.body.qrOrderId])).status, "PENDING");
  const hosList = await call("/api/pos/qr-table-orders", { cookie: hosCookie });
  assert.equal(hosList.status, 200, JSON.stringify(hosList.body));
  assert.ok(hosList.body.orders.some(order => Number(order.qrOrderId) === Number(submitted.body.qrOrderId)));
  let approvalBody = { qrOrderId: submitted.body.qrOrderId, action: "ACCEPT" };
  let expectedAcceptedQty = 1;
  if (process.argv.includes("--edited-approval")) {
    await db.execute("UPDATE table_sessions SET person_count=0,baby_count=0,people_count_source='UNSET' WHERE session_id=?", [fixture.visit]);
    const refreshedQueue = await call("/api/pos/qr-table-orders", { cookie: hosCookie });
    const baselineOrder = refreshedQueue.body.orders.find(order => Number(order.qrOrderId) === Number(submitted.body.qrOrderId));
    const originalRows = await db.execute("SELECT qr_order_item_id,qty FROM qr_order_items WHERE qr_order_id=? ORDER BY qr_order_item_id", [submitted.body.qrOrderId]);
    assert.equal(originalRows[0].length, 1);
    expectedAcceptedQty = Number(originalRows[0][0].qty) + 1;
    const baseline = { sessionId: baselineOrder.sessionId, visitorAdultCount: baselineOrder.visitorAdultCount,
      visitorChildCount: baselineOrder.visitorChildCount, totalAmount: baselineOrder.totalAmount,
      people: { origin: baselineOrder.people.origin, adult: baselineOrder.people.adult, child: baselineOrder.people.child },
      items: originalRows[0].map(row => ({ qrOrderItemId: Number(row.qr_order_item_id), qty: Number(row.qty) })) };
    approvalBody = { ...approvalBody, edit: { baseline, visitors: { adult: 2, child: 0 },
      quantities: baseline.items.map(item => ({ ...item, qty: expectedAcceptedQty })) } };
  }
  const approved = await call("/api/pos/qr-table-orders", { method: "PATCH", cookie: hosCookie, body: approvalBody });
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  if (process.argv.includes("--edited-approval")) {
    const acceptedRow = await one("SELECT qty,total_amount FROM order_items WHERE order_id=? AND item_type='NORMAL' AND parent_order_item_id IS NULL", [approved.body.acceptedOrderId]);
    assert.equal(Number(acceptedRow.qty), expectedAcceptedQty);
    assert.equal(Number(acceptedRow.total_amount), Number(menu.price) * expectedAcceptedQty);
    const originalRow = await one("SELECT qty FROM qr_order_items WHERE qr_order_id=?", [submitted.body.qrOrderId]);
    assert.equal(Number(originalRow.qty), 1, "original customer request remains unchanged");
    const visit = await one("SELECT person_count,baby_count,people_count_source FROM table_sessions WHERE session_id=?", [fixture.visit]);
    assert.deepEqual([Number(visit.person_count), Number(visit.baby_count), visit.people_count_source], [2, 0, "STAFF"]);
    const staffHistory = await call(`/api/qr/staff-order-history?tableId=${fixture.table}`, { cookie: hosCookie });
    const finalHistory = staffHistory.body.orders.find(order => order.qrOrderId === submitted.body.qrOrderId);
    assert.deepEqual(finalHistory.items.map(item => item.qty), [expectedAcceptedQty]);
    assert.equal(Number(finalHistory.totalAmount), Number(menu.price) * expectedAcceptedQty);
    console.log("PASS edited approval: server quantity/amount, STAFF visitor source, preserved original QR request, final staff history");
  }
  if(process.argv.includes('--kds-e2e')) {
    const kdsStaff=await one("SELECT staff_id FROM staff WHERE is_active=1 AND kds_enabled=1 AND terminated_at IS NULL ORDER BY staff_id LIMIT 1");
    assert.ok(kdsStaff);
    const trust=randomBytes(32).toString('base64url'),session=randomBytes(32).toString('base64url');
    fixture.kdsTrust=Number((await db.execute("INSERT INTO program_trust_tokens(program,token_hash,enrolled_by_staff_id) VALUES('KDS',?,?)",[createHash('sha256').update(trust).digest('hex'),kdsStaff.staff_id]))[0].insertId);
    fixture.kdsStaffSession=Number((await db.execute("INSERT INTO staff_sessions(staff_id,trust_token_id,session_token_hash,session_type,status) VALUES(?,?,?,'KDS','ACTIVE')",[kdsStaff.staff_id,fixture.kdsTrust,createHash('sha256').update(session).digest('hex')]))[0].insertId);
    const cookie=`tdk_kds_session=${session}; tdk_kds_trust_${fixture.kdsTrust}=${trust}`;
    const tasks=(await call('/api/kitchen',{cookie})).body.tasks.filter(t=>t.orderId===approved.body.acceptedOrderId);
    assert.ok(tasks.length);
    for(const task of tasks){
      const started=await call(`/api/kitchen/tasks/${task.taskId}`,{method:'POST',cookie,body:{action:'MENU',expectedStatus:task.status,expectedChangedAtMs:task.changedAtMs}});
      assert.equal(started.status,200,JSON.stringify(started.body));
      await new Promise(done=>setTimeout(done,(started.body.startUndoWindowMs??3000)+100));
      const cooking=(await call('/api/kitchen',{cookie})).body.tasks.find(t=>t.taskId===task.taskId);
      const requested=await call(`/api/kitchen/tasks/${task.taskId}`,{method:'POST',cookie,body:{action:'REQUEST_COMPLETION',expectedStatus:cooking.status,expectedChangedAtMs:cooking.changedAtMs,completionInputButton:'MENU'}});
      assert.equal(requested.status,200,JSON.stringify(requested.body));
      await new Promise(done=>setTimeout(done,(requested.body.completionCountdownSeconds??3)*1000+100));
      const done=await call(`/api/kitchen/tasks/${task.taskId}`,{method:'POST',cookie,body:{action:'FINALIZE_COMPLETION',expectedStatus:'COOKING',expectedChangedAtMs:cooking.changedAtMs,expectedRequestAtMs:requested.body.requestedAtMs}});
      assert.equal(done.status,200,JSON.stringify(done.body));
      assert.equal((await one('SELECT status FROM kds_tasks WHERE task_id=?',[task.taskId])).status,'DONE');
    }
    console.log('PASS QR-E2E',JSON.stringify({qrOrderId:submitted.body.qrOrderId,orderId:approved.body.acceptedOrderId,taskIds:tasks.map(t=>t.taskId),menuId:menu.menuId,status:'DONE'}));
  }
  const otherHistory = await call("/api/qr/table-orders", { cookie: customers[1 - winner] });
  assert.equal(otherHistory.status, 200);
  assert.equal(otherHistory.body.canViewCurrentVisitOrders, true);
  assert.equal(otherHistory.body.posOrders.length, 1);
  assert.equal(Number(otherHistory.body.confirmedSummary.grossAmount), Number(menu.price) * expectedAcceptedQty);
  await save({ ...defaults, authEnabled: false });
  assert.equal((await postOrder(customers[1 - winner])).body.code, "OTHER_REPRESENTATIVE");
  const followupId = randomUUID();
  const duplicates = await Promise.all([postOrder(customers[winner], followupId), postOrder(customers[winner], followupId)]);
  assert.deepEqual(duplicates.map(result => result.status).sort(), [200, 201]);
  assert.equal(duplicates[0].body.qrOrderId, duplicates[1].body.qrOrderId);
  const followup = duplicates[0];
  const decisions = await Promise.all(["ACCEPT", "REJECT"].map(action =>
    call("/api/pos/qr-table-orders", { method: "PATCH", cookie: hosCookie, body: { qrOrderId: followup.body.qrOrderId, action } })));
  assert.deepEqual(decisions.map(result => result.status).sort(), [200, 409]);
  const complete = await call(`/api/table-sessions/${fixture.visit}`, { method: "PATCH", cookie: posCookie });
  assert.equal(complete.status, 200, JSON.stringify(complete.body));
  const oldHistory = await call("/api/qr/table-orders", { cookie: customers[1] });
  assert.ok(oldHistory.status === 401 || oldHistory.body?.posOrders?.length === 0,
    "A completed visit must not expose old orders");
  fixture.cancelledVisit = Number((await db.execute(`INSERT INTO table_sessions
    (table_id,status,session_kind,opened_by_staff_id) VALUES (?,'OPEN','DINE_IN',?)`,
  [fixture.table, staff.staff_id]))[0].insertId);
  const newCustomer = qrCookie((await call(`/tdkqrs/${identifier}`)).response);
  const newOrder = await postOrder(newCustomer);
  assert.equal(newOrder.status, 201);
  assert.equal((await status(newCustomer)).body.representativeState, "OWN_PENDING");
  const newApproval = await call("/api/pos/qr-table-orders", { method: "PATCH", cookie: hosCookie,
    body: { qrOrderId: newOrder.body.qrOrderId, action: "ACCEPT" } });
  const cancelledClaim = await one("SELECT table_session_id,state FROM qr_table_order_claims WHERE table_id=?", [fixture.table]);
  assert.equal(newApproval.status, 200, JSON.stringify(newApproval.body));
  assert.equal(cancelledClaim?.state, "CONFIRMED");
  assert.equal(Number(cancelledClaim.table_session_id), fixture.cancelledVisit);

  const loginId = `zzcancel${tag}`;
  const pin = String(randomInt(100000, 1000000));
  const salt = randomBytes(16).toString("hex");
  const pinHash = `scrypt$16384$8$1$${salt}$${scryptSync(pin, salt, 64).toString("hex")}`;
  fixture.cancellingStaff = Number((await db.execute(
    "INSERT INTO staff (staff_code,name,admin_login_id,employee_pin_hash) VALUES (?,?,?,?)",
    [loginId, "QR cancellation fixture", loginId, pinHash]))[0].insertId);
  const cancel = await call("/api/table-cancellations", { method: "POST", cookie: posCookie,
    body: { tableId: fixture.table, loginId, pin, reason: "고객 요청" } });
  assert.equal(cancel.status, 200, JSON.stringify(cancel.body));
  assert.equal((await one("SELECT status FROM table_sessions WHERE session_id=?", [fixture.cancelledVisit])).status, "CANCELLED");
  assert.equal(await readClaim(), null, "POS cancellation must release the confirmed representative");
  assert.equal((await status(newCustomer)).status, 401);
  const afterPosCancel = qrCookie((await call(`/tdkqrs/${identifier}`)).response);
  assert.equal((await status(afterPosCancel)).body.representativeState, "NO_REPRESENTATIVE");
  assert.equal((await postOrder(afterPosCancel)).status, 201);
  console.log("POS cancellation regression PASS: closed customer, released claim, and a new pending order");
  console.log("QR ordering HTTP integration PASS: live manual, scheduled and business settings; safe closure; authentication ON/OFF; concurrent claim; HOS approval while closed; representative follow-up and COMPLETE isolation");
} catch (error) {
  if (!(process.argv.includes("--visitor-only") && error instanceof Error && error.message === "VISITOR_ONLY_COMPLETED") &&
    !(process.argv.includes("--edited-approval-only") && error instanceof Error && error.message === "EDITED_APPROVAL_ONLY_COMPLETED")) throw error;
} finally {
  try {
    try { await restoreSettings(); console.log("QR ordering settings restored"); }
    finally { await cleanup(); console.log("QR ordering isolated fixture cleanup PASS"); }
  } finally { await db.end(); }
}
