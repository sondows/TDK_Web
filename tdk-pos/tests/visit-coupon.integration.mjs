import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID, scryptSync } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const base = new URL(process.env.TDK_COUPON_TEST_URL ?? "http://localhost:3000");
assert.ok(base.href === base.origin + "/" && base.protocol === "http:" && ["localhost", "127.0.0.1"].includes(base.hostname));
const tag = "ZZCV" + randomBytes(6).toString("hex");
const hash = value => createHash("sha256").update(value).digest("hex");
let pos;
let hos;
async function api(path, { body, cookie = pos, status = 200, method = body ? "POST" : "GET" } = {}) {
  const response = await fetch(new URL(path, base), { method, redirect: "manual", cache: "no-store",
    signal: AbortSignal.timeout(30000), headers: { ...(cookie && { cookie }),
      ...(body && { origin: base.origin, "content-type": "application/json" }) }, body: body && JSON.stringify(body) });
  const data = await response.clone().json().catch(() => null);
  if (status !== null) assert.equal(response.status, status, `${method} ${path} ${JSON.stringify(data)}`);
  return { data, response };
}

assert.equal((await api("/api/db-test")).data.result[0].database_name.toUpperCase(), "TDK_POS_TEST");
const db = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST" });
const run = async (sql, params = []) => (await db.execute(sql, params))[0];
const first = async (sql, params = []) => (await run(sql, params))[0];
const insert = async (sql, params = []) => Number((await run(sql, params)).insertId);
const visits = [];
const tables = [];
const menuIds = [];
const trustIds = [];
const loginIds = [];
const partyGroupIds = [];
const partyCustomerIds = [];
const extraStaffIds = [];
let customerId;
let staffId;

async function login(program, owner = staffId) {
  const trust = randomBytes(32).toString("base64url");
  const session = randomBytes(32).toString("base64url");
  const trustId = await insert("INSERT INTO program_trust_tokens (program,token_hash,enrolled_by_staff_id) VALUES (?,?,?)", [program, hash(trust), owner]);
  trustIds.push(trustId);
  loginIds.push(await insert("INSERT INTO staff_sessions (staff_id,trust_token_id,session_token_hash,session_type,status) VALUES (?,?,?,?,'ACTIVE')",
    [owner, trustId, hash(session), program]));
  return `tdk_${program.toLowerCase()}_session=${session}; tdk_${program.toLowerCase()}_trust_${trustId}=${trust}`;
}

async function makeTable() {
  const name = tag + tables.length;
  const tableId = await insert("INSERT INTO dining_tables (table_no,capacity,is_active) VALUES (?,8,1)", [name]);
  const table = { tableId, name };
  tables.push(table);
  return table;
}

const visit = async () => openVisit(await makeTable());

async function openVisit(table) {
  const { data } = await api("/api/table-sessions", { body: { tableId: table.tableId, personCount: 2 } });
  assert.ok(data.success && data.sessionId);
  const value = { ...table, sessionId: data.sessionId };
  visits.push(value);
  return value;
}

async function status(v) {
  return (await api(`/api/checkouts?tableId=${v.tableId}`)).data;
}

async function act(v, body, expectedStatus = 200, state) {
  const version = state ?? await status(v);
  return (await api("/api/checkouts", { body: { ...body, tableId: v.tableId, expectedBillVersion: version.billVersion }, status: expectedStatus })).data;
}

const checkout = (v, expectation = 200) => act(v, { action: "COMPLETE" }, expectation);
const order = (v, menuId, qty = 1, cookie = pos) => api(`/api/table-sessions/${v.sessionId}/orders`, {
  cookie, body: { requestId: randomUUID(), items: [{ menuId, qty }] },
});
const coupon = (quantity = 2) => ({ action: "PAY_CUSTOMER", customerId, amount: 15_000 * quantity, couponQuantity: quantity, requestKey: randomUUID() });

function amounts(state, expected) {
  assert.deepEqual([state.total, state.coupon.face, state.coupon.applied, state.coupon.unused, state.remaining], expected);
}

async function linkQr(v) {
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  const identifier = Array.from(randomBytes(16), byte => alphabet[byte % alphabet.length]).join("");
  const table = tables.find(table => table.tableId === v.tableId);
  table.qrCode = await insert(`INSERT INTO qr_codes (identifier,management_number,target_type,status,created_by_staff_id)
    VALUES (?,?,'TABLE_ORDER','IN_USE',?)`, [identifier, tag + "QR" + tables.indexOf(table), staffId]);
  await insert("INSERT INTO qr_table_links (qr_code_id,table_id,assigned_by_staff_id) VALUES (?,?,?)", [table.qrCode, v.tableId, staffId]);
  return identifier;
}

async function scanQr(identifier, previousCookie = null) {
  const entry = await api(`/tdkqrs/${identifier}`, { cookie: previousCookie, status: null });
  assert.ok([302, 307].includes(entry.response.status));
  assert.ok(["/qrorder", "/qrorder/order"].includes(new URL(entry.response.headers.get("location"), base).pathname));
  const cookie = entry.response.headers.getSetCookie().find(value => value.startsWith("tdkon_qr_session="))?.split(";")[0];
  assert.ok(cookie);
  return cookie;
}

async function pendingQr(v, menuId, name, price) {
  await scanQr(await linkQr(v));
  const session = await first("SELECT qr_session_id FROM qr_sessions WHERE table_id=?", [v.tableId]);
  const id = await insert("INSERT INTO qr_orders (qr_session_id,client_request_id,status,subtotal_amount,total_amount) VALUES (?,?,'PENDING',?,?)",
    [session.qr_session_id, randomUUID(), price, price]);
  await insert("INSERT INTO qr_order_items (qr_order_id,menu_id,item_name,qty,unit_price,total_amount) VALUES (?,?,?,1,?,?)",
    [id, menuId, name, price, price]);
  return id;
}

try {
  assert.equal((await first("SELECT DATABASE() AS db")).db.toUpperCase(), "TDK_POS_TEST");
  const migration = await first(`SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='party_groups' AND COLUMN_NAME='party_customer_id'`);
  assert.ok(migration, "Apply 20261201_party_group_customer.sql to TDK_POS_TEST before running this suite");
  const salt = randomBytes(16).toString("hex");
  const pinHash = `scrypt$16384$8$1$${salt}$${scryptSync("041761", salt, 64).toString("hex")}`;
  staffId = await insert(`INSERT INTO staff (staff_code,name,admin_login_id,employee_pin_hash,role,is_active,pos_enabled,hos_enabled)
    VALUES (?,?,?,?,'MANAGER',1,1,1)`, [tag, tag, tag.toLowerCase(), pinHash]);
  pos = await login("POS");
  hos = await login("HOS");
  customerId = await insert(`INSERT INTO customers (name,is_payment_managed,uses_fixed_coupon,fixed_coupon_amount,
    fixed_coupon_balance_policy,fixed_coupon_cash_change_enabled,auto_complete_payment,auto_print_sign_receipt)
    VALUES (?,1,1,15000,'FORFEIT',0,0,0)`, [tag]);
  const { category_id: categoryId } = await first("SELECT category_id FROM menu_categories WHERE is_active=1 ORDER BY sort_order,category_id LIMIT 1");
  const names = ["흑돼지김치찌개 " + tag, "계란말이 " + tag, "추가 주문 " + tag, "일행 주문 " + tag];
  for (const [index, price] of [10000, 4000, 6000, 3000].entries()) {
    menuIds.push(await insert("INSERT INTO menus (menu_code,pos_name,category_id,price,is_active,is_qr_visible,kds_visible) VALUES (?,?,?,?,1,1,0)",
      [tag + index, names[index], categoryId, price]));
  }
  const [stew, egg, additional, partyItem] = menuIds;
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());
  const summary = async () => (await api("/api/sales/summary", { body: { loginId: tag, pin: "041761", startDate: today, endDate: today } })).data.summary;
  const initialSummary = await summary();
  const otherPos = await login("POS");
  const duplicate = await visit();
  await order(duplicate, stew, 2);
  const started = await status(duplicate);
  const registration = coupon();
  const results = await Promise.all([
    act(duplicate, registration, null, started),
    act(duplicate, registration, null, started),
  ]);
  assert.equal(results.filter(result => result.success).length, 1, JSON.stringify(results));
  assert.equal((await status(duplicate)).payments.length, 1);

  const v = await visit();
  const qrIdentifier = await linkQr(v);
  const oldQr = await scanQr(qrIdentifier);
  assert.equal((await api("/api/qr/order-auth", { cookie: oldQr })).data.success, true);
  const finalizedCoupon = id => first("SELECT description FROM audit_logs WHERE action_type='VISIT_COUPON_FINALIZED' AND entity_type='PAYMENT' AND entity_id=?", [id]);

  const registered = async () => {
    const state = await status(v);
    amounts(state, [20000, 30000, 20000, 10000, 0]);
    assert.equal(state.settled, true);
    assert.equal(state.payments.length, 1);
    assert.equal(await finalizedCoupon(state.payments[0].paymentId), undefined);
  };

  let view;
  let openSummary;
  let finalSummary;
  let final;
  let nextVisit;
  const prepareFinal = async () => {
    view = await status(v);
    amounts(view, [24000, 30000, 24000, 6000, 0]);
    openSummary = await summary();
    assert.deepEqual([openSummary.pendingAmount, openSummary.pendingCount, openSummary.grossSales],
      [initialSummary.pendingAmount, initialSummary.pendingCount, initialSummary.grossSales]);
  };

  const reopenSameTable = async addOrder => {
    assert.equal((await first("SELECT status FROM table_sessions WHERE session_id=?", [v.sessionId])).status, "CLOSED");
    assert.deepEqual(JSON.parse((await finalizedCoupon(view.payments[0].paymentId)).description),
      { sessionId: v.sessionId, face: 30000, applied: 24000, forfeited: 6000 });
    const stale = await api(`/api/checkouts?tableId=${v.tableId}`, { cookie: otherPos, status: 404 });
    assert.equal(stale.data.success, false);
    await api("/api/checkouts", { status: 404, body: { action: "COMPLETE", tableId: v.tableId, expectedBillVersion: view.billVersion } });
    nextVisit = await openVisit(v);
    assert.notEqual(nextVisit.sessionId, v.sessionId);
    const fresh = await status(nextVisit);
    amounts(fresh, [0, 0, 0, 0, 0]);
    assert.deepEqual(fresh.payments, []);
    await addOrder(nextVisit);
    const next = await status(nextVisit);
    amounts(next, [4000, 0, 0, 0, 4000]);
    assert.deepEqual(next.sessionIds, [nextVisit.sessionId]);
    assert.deepEqual(next.payments, []);
    finalSummary = await summary();
  };

  if (process.argv.includes("--browser")) {
    await withPromotionChrome({ base, cookie: pos }, async ({ navigate, wait, click, button, evaluate }) => {
      const path = `/tdkpos?refreshTables=1&selectedTableId=${v.tableId}`;
      const go = () => navigate(path);
      const paymentDialog = `document.querySelector('button[aria-label="결제창 닫기"]')`;
      const openPayment = () => wait(`(() => {
        if (${paymentDialog}) return true;
        (${button("계산")})?.click();
        return false;
      })()`, "POS payment modal");
      const visible = (applied, remainder) => `(() => {
        const panel = document.querySelector("[data-visit-coupon]");
        return !!panel && panel.textContent.includes(${JSON.stringify(applied)}) &&
          panel.textContent.includes(${JSON.stringify(remainder)}) && panel.textContent.includes("결제완료 시 미사용 차액 소멸 처리") && document.body.textContent.includes("추가 결제 금액0");
      })()`;
      const couponLayout = () => evaluate(`(() => {
        const modal = [...document.querySelectorAll('section[role="dialog"]')].find(section => section.querySelector('[aria-label="결제수단 선택"]'));
        const grid = modal?.querySelector(":scope > div.grid");
        const cash = grid?.children[1];
        const keypad = grid?.children[2];
        const coupon = cash?.querySelector("[data-visit-coupon]");
        const actions = cash?.querySelector("[data-payment-primary-actions]");
        const completion = actions?.querySelector("button:last-child");
        const reset = [...(keypad?.querySelectorAll("button") ?? [])].find(button => button.textContent.trim() === "결제 초기화");
        const receipt = [...(keypad?.querySelectorAll("button") ?? [])].find(button => button.textContent.trim().startsWith("영수증"));
        const rect = element => { const box = element?.getBoundingClientRect(); return box && {top:box.top,bottom:box.bottom}; };
        return {coupon:rect(coupon),actions:rect(actions),completion:rect(completion),reset:rect(reset),receipt:rect(receipt)};
      })()`);
      const submitOrder = async (name, qty) => {
        const add = `document.querySelector(${JSON.stringify(`button[aria-label=${JSON.stringify(name + " 주문예정에 1개 추가")}]`)})`;
        await wait(`document.querySelector('.pos-category-button:not(:disabled)') && !!(${add})`, `table is selected and menu ${name} is available`);
        for (let i = 0; i < qty; i++) await click(add);
        await wait(`!!(${button("주문")})`, "order button is enabled");
        await click(button("주문"));
        await wait(`!document.querySelector('[aria-label="장바구니 비우기"]') && document.body.textContent.includes(${JSON.stringify(name)})`, "order was sent");
      };
      await go();
      await submitOrder(names[0], 2);
      await openPayment();
      const customerPicker = `document.querySelector('button[aria-label="고객 선택"]')`;
      await wait(`!!(${customerPicker})`, "customer picker button");
      await click(customerPicker);
      const option = button(tag, `document.querySelector('[aria-label="고객 목록"]')`);
      await wait(`!!(${option})`, "test customer appears in the list");
      await click(option);
      await wait(`!!(${button("기타")})`, "other payments button");
      await click(button("기타"));
      const method = button(tag, `document.querySelector('[aria-label="고객결제 및 결제수단 목록"]')`);
      await wait(`!!(${method})`, "test customer's payment method");
      await click(method);
      await click(button("쿠폰"));
      const otherPayment = `document.querySelector('button[aria-label="기타결제 닫기"]')?.closest('section')`;
      await click(button("2", otherPayment));
      await click(button("확인", otherPayment));
      await wait(visible("-20,000", "10,000"), "initial coupon balance");
      const couponBounds = await couponLayout();
      assert.ok(couponBounds.coupon && couponBounds.actions && couponBounds.completion && couponBounds.reset && couponBounds.receipt,
        "coupon details and both button groups must remain visible together");
      assert.ok(couponBounds.coupon.bottom <= couponBounds.actions.top, "coupon details must not overlap the bottom-aligned payment actions");
      assert.ok(Math.abs(couponBounds.completion.bottom - Math.max(couponBounds.reset.bottom, couponBounds.receipt.bottom)) <= 1,
        "coupon checkout keeps center and right buttons bottom-aligned");
      await registered();
      await click(paymentDialog);
      await wait('!document.querySelector("[data-visit-coupon]")', "leave payment modal");
      await submitOrder(names[1], 1);
      await openPayment();
      await wait(visible("-24,000", "6,000"), "coupon balance after reopening");
      await go();
      await openPayment();
      await wait(visible("-24,000", "6,000"), "coupon balance after reload");
      const live = await order(v, egg);
      await wait(visible("-28,000", "2,000"), "payment modal refreshes after an order from another client");
      const liveItem = await first("SELECT order_item_id FROM order_items WHERE order_id=?", [live.data.orderId]);
      await api("/api/order-items/cancellations/batch", { body: { currentSessionId: v.sessionId, reason: "고객 요청", loginId: tag, pin: "041761",
        cancellations: [{ orderItemId: liveItem.order_item_id, qty: 1 }] } });
      await wait(visible("-24,000", "6,000"), "payment modal refreshes after cancellation");
      await prepareFinal();
      // Observe the real checkout response. Keep this Chrome test off the physical printer.
      await evaluate(`(() => {
        const fetchOriginal = window.fetch.bind(window);
        window.checkoutCompletions = [];
        window.fetch = async (path, options) => {
          if (path === "/api/pos-settings/receipt-auto-print") return Response.json({ success: true, enabled: false });
          const response = await fetchOriginal(path, options);
          if (path === "/api/checkouts" && options?.body && JSON.parse(options.body).action === "COMPLETE") {
            window.checkoutCompletions.push(await response.clone().json());
          }
          return response;
        };
      })()`);
      const complete = button("결제완료");
      await wait(`!!(${complete})`, "final completion enabled");
      await evaluate(`(() => { const control = ${complete}; control.click(); control.click(); })()`);
      await wait(`window.checkoutCompletions.length === 1 && !(${paymentDialog})`, "double click completes once and closes the payment modal");
      const completions = await evaluate("window.checkoutCompletions");
      assert.equal(completions.length, 1);
      final = completions[0];
      assert.equal(final.success, true);
      await evaluate("location.reload()");
      const closedTable = `document.body.textContent.includes(${JSON.stringify(v.name)}) && !(${paymentDialog})`;
      await wait(`!window.checkoutCompletions && ${closedTable}`, "closed table after reload");
      await navigate("/tdkpos/sales");
      await wait(`location.pathname === "/tdkpos/sales" && document.readyState === "complete"`, "navigate away from closed visit");
      await evaluate("history.back()");
      await wait(`location.pathname === "/tdkpos" && ${closedTable}`, "back does not restore the expired coupon");
      assert.equal(await evaluate(`!!document.querySelector("[data-visit-coupon]")`), false);
      await reopenSameTable(async () => {
        await go();
        await submitOrder(names[1], 1);
        await openPayment();
        await wait(`!document.querySelector("[data-visit-coupon]") && document.body.textContent.includes("총 결제금액4,000원")`, "same table's new visit shows 4,000 and no prior coupon");
      });
      console.log("PASS Chrome: POS order, coupon, extra order, double click, completion, reload/back, and independent next visit");
      for (const reopenBeforePoll of [false, true]) {
        const remote = await visit();
        await order(remote, stew, 2);
        await act(remote, coupon());
        await navigate(`/tdkpos?refreshTables=1&selectedTableId=${remote.tableId}`);
        await openPayment();
        await wait(visible("-20,000", "10,000"), "coupon visible on the first POS");
        const remoteBill = await status(remote);
        await api("/api/checkouts", { cookie: otherPos, body: { tableId: remote.tableId, action: "COMPLETE", expectedBillVersion: remoteBill.billVersion } });
        if (reopenBeforePoll) await order(await openVisit(remote), egg);
        await wait(`document.querySelector('[role="alert"]')?.textContent.includes("이용 회차가 종료되었거나 변경되었습니다") &&
          !document.querySelector('[data-visit-coupon]') && !(${button("결제완료")})`, "the first POS invalidates its previous visit after another POS completes it");
        await click(paymentDialog);
      }
      console.log("PASS Chrome: a second POS closes the active modal's visit and the old modal cannot display the next bill");

      const reviewVisit = await visit();
      await order(reviewVisit, stew, 2);
      const removed = await order(reviewVisit, stew);
      await order(reviewVisit, egg);
      await act(reviewVisit, coupon());
      await act(reviewVisit, { action: "PAY", methodCode: "CARD", amount: 4000 });
      const removedItem = await first("SELECT order_item_id FROM order_items WHERE order_id=?", [removed.data.orderId]);
      await api("/api/order-items/cancellations/batch", { body: { currentSessionId: reviewVisit.sessionId, reason: "고객 요청", loginId: tag, pin: "041761",
        cancellations: [{ orderItemId: removedItem.order_item_id, qty: 1 }] } });
      await navigate(`/tdkpos?refreshTables=1&selectedTableId=${reviewVisit.tableId}`);
      await openPayment();
      await wait(`document.querySelector('[data-visit-coupon] [role="alert"]')?.textContent.includes("취소·환불") &&
        document.querySelector('[data-visit-coupon]')?.textContent.includes("기타 결제 완료4,000원") && !(${button("결제완료")})`,
      "cancellation review retains the approved card and disables completion");
      console.log("PASS Chrome: a reduced order retains the approved 4,000 card tender and displays the review alert");
    });
  } else {
    await order(v, stew, 2);
    await act(v, coupon());
    await registered();
    await order(v, egg);
    await prepareFinal();
    final = await checkout(v);
    await reopenSameTable(next => order(next, egg));
  }

  const paymentId = view.payments[0].paymentId;
  assert.equal(final.forfeited, 6000);
  assert.equal((await first("SELECT status FROM table_sessions WHERE session_id=?", [v.sessionId])).status, "CLOSED");
  assert.equal(JSON.parse((await finalizedCoupon(paymentId)).description).forfeited, 6000);
  const registrationDetail = await first("SELECT forfeited_amount,cash_change_amount FROM payment_other_details WHERE payment_id=?", [paymentId]);
  assert.deepEqual([Number(registrationDetail.forfeited_amount), Number(registrationDetail.cash_change_amount)], [10000, 0]);
  const couponLedger = await run("SELECT entry_type,amount FROM customer_prepaid_ledger WHERE payment_id=?", [paymentId]);
  assert.deepEqual(couponLedger.map(row => [row.entry_type, Number(row.amount)]), [["CUSTOMER_PAYMENT", -30000]]);
  const allocations = await run("SELECT session_id,applied_amount FROM payment_session_allocations WHERE payment_id=?", [paymentId]);
  assert.deepEqual(allocations.map(row => [row.session_id, Number(row.applied_amount)]), [[v.sessionId, 24000]]);
  const saleId = final.completedCheckoutIds[0];
  const sale = (await api(`/api/sales?checkoutId=${saleId}`)).data.sale;
  assert.deepEqual([sale.totalAmount, sale.approvedAmount, sale.payments[0].amount, sale.payments[0].appliedAmount],
    [24000, 24000, 30000, 24000]);
  assert.equal(sale.items.reduce((sum, item) => sum + item.amount, 0), 24000);
  assert.equal((await first("SELECT COUNT(*) AS total FROM audit_logs WHERE action_type='VISIT_COUPON_FINALIZED' AND entity_id=?", [paymentId])).total, 1);
  const listing = (await api("/api/sales")).data.sales;
  assert.equal(listing.find(sale => sale.checkoutId === saleId)?.totalAmount, 24000);
  assert.deepEqual([finalSummary.grossSales - openSummary.grossSales, finalSummary.otherAmount - openSummary.otherAmount], [24000, 24000]);

  const oldBill = await api(`/api/table-sessions/${v.sessionId}/orders`, { cookie: otherPos, status: null,
    body: { requestId: randomUUID(), items: [{ menuId: egg, qty: 1 }] } });
  assert.ok([404, 409].includes(oldBill.response.status));
  await api("/api/checkouts", { cookie: otherPos, status: 409, body: { tableId: v.tableId, action: "COMPLETE", expectedBillVersion: view.billVersion } });
  await api("/api/checkouts", { cookie: otherPos, status: 409, body: { tableId: v.tableId, action: "CANCEL_PAYMENT", paymentId } });
  const nextBill = await status(nextVisit);
  await api(`/api/checkouts?tableId=${v.tableId}&expectedSessionId=${v.sessionId}`, { cookie: otherPos, status: 404 });
  await api("/api/checkouts", { cookie: otherPos, status: 404, body: { tableId: v.tableId, expectedSessionId: v.sessionId,
    action: "PAY", methodCode: "CASH", amount: 4000, expectedBillVersion: nextBill.billVersion } });
  assert.deepEqual((await status(nextVisit)).payments, []);
  const oldQrSession = await first("SELECT qr_session_id,status FROM qr_sessions WHERE table_id=? AND token_hash=?", [v.tableId, hash(oldQr.split("=")[1])]);
  assert.equal(oldQrSession.status, "CLOSED");
  const qrRequest = { requestId: randomUUID(), cart: [{ menuId: egg, qty: 1, options: [] }] };
  const qrOrders = await first("SELECT COUNT(*) AS n FROM qr_orders WHERE qr_session_id=?", [oldQrSession.qr_session_id]);
  await api("/api/qr/table-orders", { cookie: oldQr, body: qrRequest, status: 401 });
  assert.deepEqual(await first("SELECT COUNT(*) AS n FROM qr_orders WHERE qr_session_id=?", [oldQrSession.qr_session_id]), qrOrders);
  const newQr = await scanQr(qrIdentifier, oldQr);
  assert.notEqual(newQr, oldQr);
  const { data: qrPolicy } = await api("/api/qr/order-auth", { cookie: newQr });
  assert.equal(qrPolicy.success, true);
  const newQrSession = await first("SELECT status FROM qr_sessions WHERE table_id=? AND token_hash=?", [v.tableId, hash(newQr.split("=")[1])]);
  assert.equal(newQrSession.status, "ACTIVE");
  const freshQrOrder = await api("/api/qr/table-orders", { cookie: newQr, body: qrRequest, status: null });
  if (!qrPolicy.availability.allowed) {
    assert.ok(["QR_ORDERING_CLOSED", "QR_ORDERING_UNAVAILABLE"].includes(freshQrOrder.data.code));
  } else if (qrPolicy.authUnavailable) {
    assert.equal(freshQrOrder.data.code, "QR_AUTH_UNAVAILABLE");
  } else if (qrPolicy.authEnabled) {
    assert.deepEqual([freshQrOrder.response.status, freshQrOrder.data.code], [403, "AUTH_REQUIRED"]);
  } else {
    assert.equal(freshQrOrder.response.status, 201);
    await api("/api/pos/qr-table-orders", { cookie: hos, method: "PATCH", body: { qrOrderId: freshQrOrder.data.qrOrderId, action: "ACCEPT" } });
    amounts(await status(nextVisit), [8000, 0, 0, 0, 8000]);
  }
  console.log("PASS new QR policy:", freshQrOrder.data.code ?? freshQrOrder.response.status);
  assert.equal((await first("SELECT status FROM payments WHERE payment_id=?", [paymentId])).status, "APPROVED");
  console.log("PASS reuse: old POS orders, checkout and QR blocked; new visit, new QR and old sale independent");

  const receiptFor = async (id, total, expected, forfeited = 0) => {
    const { data } = await api("/api/sales", { body: { checkoutId: id } });
    const { receipt, document } = data;
    assert.equal(receipt.totalAmount, total);
    assert.equal(receipt.items.reduce((sum, item) => sum + item.amount, 0), total);
    const byMethodAndAmount = (left, right) => left[0].localeCompare(right[0]) || left[1] - right[1];
    assert.deepEqual(receipt.payments.map(payment => [payment.methodCode, payment.amount]).sort(byMethodAndAmount), expected.slice().sort(byMethodAndAmount));
    assert.equal(receipt.payments.reduce((total, payment) => total + payment.couponForfeitedAmount, 0), forfeited);
    assert.equal(JSON.stringify(document.commands).includes("잔돈 반환 불가"), forfeited > 0);
  };
  await receiptFor(saleId, 24000, [["CUSTOMER_PAYMENT", 24000]], 6000);
  const equal = await visit();
  await order(equal, stew, 3);
  await act(equal, coupon());
  amounts(await status(equal), [30000, 30000, 30000, 0, 0]);
  const exact = await checkout(equal);
  await receiptFor(exact.completedCheckoutIds[0], 30000, [["CUSTOMER_PAYMENT", 30000]]);

  const transfer = await first("SELECT payment_method_id FROM payment_methods WHERE method_code='TRANSFER' AND is_active=1");
  const beforeMixedPayments = await summary();
  for (const [method, payment] of [
    ["CARD", { action: "PAY", methodCode: "CARD", amount: 4000 }],
    ["CASH", { action: "PAY", methodCode: "CASH", amount: 4000 }],
    ["TRANSFER", { action: "PAY_OTHER", paymentMethodId: transfer.payment_method_id, inputValue: 4000 }],
  ]) {
    const above = await visit();
    await order(above, stew, 3);
    await order(above, egg);
    await act(above, coupon());
    amounts(await status(above), [34000, 30000, 30000, 0, 4000]);
    const paid = await act(above, payment);
    assert.deepEqual([paid.tendered, paid.applied, paid.change], [4000, 4000, 0]);
    const full = await checkout(above);
    assert.equal(full.forfeited, 0);
    const expected = [["CUSTOMER_PAYMENT", 30000], [method, 4000]];
    assert.deepEqual(full.completedPayments.map(payment => [payment.methodCode, payment.appliedAmount]), expected);
    const id = full.completedCheckoutIds[0];
    const breakdown = await run(`SELECT m.method_code, p.applied_amount FROM payments p JOIN payment_methods m USING (payment_method_id)
      WHERE p.checkout_id=? AND p.status='APPROVED' ORDER BY p.payment_id`, [id]);
    assert.deepEqual(breakdown.map(row => [row.method_code, Number(row.applied_amount)]), expected);
    await receiptFor(id, 34000, expected);
  }
  const afterMixedPayments = await summary();
  const mixedMetrics = ["grossSales", "netSales", "cardAmount", "cashAmount", "otherAmount", "transactionCount"];
  assert.deepEqual(mixedMetrics.map(key => afterMixedPayments[key] - beforeMixedPayments[key]), [102000, 102000, 4000, 4000, 94000, 3]);
  console.log("PASS receipt and sales: 24,000, 30,000 and 34,000; only 4,000 each by card, cash, and transfer");

  const mixed = await visit();
  await order(mixed, stew, 2);
  await act(mixed, coupon());
  await order(mixed, stew);
  amounts(await status(mixed), [30000, 30000, 30000, 0, 0]);
  const added = await order(mixed, egg, 1, hos);
  assert.ok(added.data.orderId);
  amounts(await status(mixed), [34000, 30000, 30000, 0, 4000]);
  await checkout(mixed, 409);
  const billBeforeCard = await status(mixed);
  await act(mixed, { action: "PAY", methodCode: "CARD", amount: 4000 }, 200, billBeforeCard);
  await act(mixed, { action: "PAY", methodCode: "CARD", amount: 4000 }, 409, billBeforeCard);
  const covered = await status(mixed);
  assert.equal(covered.coupon.otherPaid, 4000);
  assert.equal(covered.payments.length, 2);
  const [item] = await run("SELECT order_item_id FROM order_items WHERE order_id=? AND menu_id=?", [added.data.orderId, egg]);
  const [tenThousand] = await run(`SELECT i.order_item_id FROM order_items i JOIN orders o USING(order_id)
    WHERE o.session_id=? AND i.menu_id=? AND i.qty=1`, [mixed.sessionId, stew]);
  assert.ok(item && tenThousand);
  await api("/api/order-items/cancellations/batch", { body: { currentSessionId: mixed.sessionId, reason: "고객 요청", loginId: tag, pin: "041761",
    cancellations: [{ orderItemId: tenThousand.order_item_id, qty: 1 }] } });
  const review = await status(mixed);
  amounts(review, [24000, 30000, 20000, 10000, 0]);
  assert.equal(review.couponReview, true);
  assert.equal(review.coupon.reviewAmount, 4000);
  await checkout(mixed, 409);
  const card = review.payments.find(payment => payment.methodCode === "CARD");
  assert.equal((await first("SELECT status FROM payments WHERE payment_id=?", [card.paymentId])).status, "APPROVED");
  await act(mixed, { action: "CANCEL_PAYMENT", paymentId: card.paymentId });
  assert.equal((await first("SELECT status FROM payments WHERE payment_id=?", [card.paymentId])).status, "CANCELLED");
  amounts(await status(mixed), [24000, 30000, 24000, 6000, 0]);
  const afterCancel = await checkout(mixed);
  assert.equal(afterCancel.forfeited, 6000);
  const correctedSale = (await api(`/api/sales?checkoutId=${afterCancel.completedCheckoutIds[0]}`)).data.sale;
  assert.equal(correctedSale.items.reduce((sum, row) => sum + row.amount, 0), 24000);
  await receiptFor(afterCancel.completedCheckoutIds[0], 24000, [["CUSTOMER_PAYMENT", 24000]], 6000);

  const twoCoupons = await visit();
  await order(twoCoupons, stew, 2);
  await order(twoCoupons, egg);
  await act(twoCoupons, coupon(1));
  await act(twoCoupons, coupon());
  const both = await status(twoCoupons);
  amounts(both, [24000, 45000, 24000, 21000, 0]);
  const [firstCoupon, secondCoupon] = both.payments;
  await act(twoCoupons, { action: "CANCEL_PAYMENT", paymentId: secondCoupon.paymentId });
  const one = await status(twoCoupons);
  amounts(one, [24000, 15000, 15000, 0, 9000]);
  assert.deepEqual(one.payments.map(payment => payment.paymentId), [firstCoupon.paymentId]);
  const cancelledCoupon = await first("SELECT status,amount,cancelled_at FROM payments WHERE payment_id=?", [secondCoupon.paymentId]);
  assert.deepEqual([cancelledCoupon.status, Number(cancelledCoupon.amount), Boolean(cancelledCoupon.cancelled_at)], ["CANCELLED", 30000, true]);
  const reversals = await first("SELECT COUNT(*) AS n,SUM(amount) AS net FROM customer_prepaid_ledger WHERE payment_id=?", [secondCoupon.paymentId]);
  assert.deepEqual([reversals.n, Number(reversals.net), await finalizedCoupon(secondCoupon.paymentId)], [2, 0, undefined]);
  console.log("PASS cancel registration: second coupon cancelled, first 15,000 preserved, reversal recorded");

  const qrVisit = await visit();
  await order(qrVisit, stew, 2);
  await act(qrVisit, coupon());
  const queued = await pendingQr(qrVisit, egg, names[1], 4000);
  await checkout(qrVisit, 409);
  const beforeApproval = await status(qrVisit);
  amounts(beforeApproval, [20000, 30000, 20000, 10000, 0]);
  assert.equal(await finalizedCoupon(beforeApproval.payments[0].paymentId), undefined);
  const [approval, oldCompletion] = await Promise.all([
    api("/api/pos/qr-table-orders", { cookie: hos, method: "PATCH", body: { qrOrderId: queued, action: "ACCEPT" } }),
    act(qrVisit, { action: "COMPLETE" }, 409, beforeApproval),
  ]);
  assert.equal(approval.data.success, true);
  assert.equal(oldCompletion.success, false);
  amounts(await status(qrVisit), [24000, 30000, 24000, 6000, 0]);
  await order(qrVisit, additional);
  amounts(await status(qrVisit), [30000, 30000, 30000, 0, 0]);
  const active = await status(qrVisit);
  const cancelId = active.payments[0].paymentId;
  await act(qrVisit, { action: "CANCEL_PAYMENT", paymentId: cancelId });
  await act(qrVisit, { action: "CANCEL_PAYMENT", paymentId: cancelId }, 409);
  amounts(await status(qrVisit), [30000, 0, 0, 0, 30000]);
  assert.equal(Number((await first("SELECT SUM(amount) AS amount FROM customer_prepaid_ledger WHERE payment_id=?", [cancelId])).amount), 0);

  const race = await visit();
  await order(race, stew, 2);
  await act(race, coupon());
  const beforeRace = await status(race);
  const contenders = await Promise.all([
    api(`/api/table-sessions/${race.sessionId}/orders`, {
      body: { requestId: randomUUID(), items: [{ menuId: egg, qty: 1 }] }, status: null,
    }),
    api("/api/checkouts", { body: { action: "COMPLETE", tableId: race.tableId, expectedBillVersion: beforeRace.billVersion }, status: null }),
  ]);
  assert.deepEqual(contenders.map(result => result.response.status).sort(), [200, 409]);

  const beforeDouble = await summary();
  const double = await visit();
  await order(double, stew, 2);
  await order(double, egg);
  await act(double, coupon());
  const doubleBill = await status(double);
  const completeRequest = { action: "COMPLETE", tableId: double.tableId, expectedBillVersion: doubleBill.billVersion };
  const simultaneous = await Promise.all([pos, otherPos].map(cookie => api("/api/checkouts", { cookie, body: completeRequest, status: null })));
  assert.deepEqual(simultaneous.map(result => result.response.status).sort(), [200, 404]);
  const doublePayment = doubleBill.payments[0].paymentId;
  assert.equal((await first("SELECT COUNT(*) AS total FROM audit_logs WHERE action_type='VISIT_COUPON_FINALIZED' AND entity_id=?", [doublePayment])).total, 1);
  assert.equal((await first("SELECT COUNT(*) AS total FROM payments WHERE checkout_id=? AND status='APPROVED'", [doubleBill.checkoutId])).total, 1);
  await receiptFor(doubleBill.checkoutId, 24000, [["CUSTOMER_PAYMENT", 24000]], 6000);
  const afterDouble = await summary();
  assert.deepEqual([afterDouble.grossSales - beforeDouble.grossSales, afterDouble.transactionCount - beforeDouble.transactionCount], [24000, 1]);

  for (let trial = 0; trial < 5; trial++) {
    const couponRace = await visit();
    await order(couponRace, stew, 2);
    await act(couponRace, coupon());
    const couponRaceBill = await status(couponRace);
    const couponRaceId = couponRaceBill.payments[0].paymentId;
    const couponContenders = await Promise.all([
      api("/api/checkouts", { body: { action: "CANCEL_PAYMENT", tableId: couponRace.tableId, paymentId: couponRaceId }, status: null }),
      api("/api/checkouts", { cookie: otherPos, body: { action: "COMPLETE", tableId: couponRace.tableId, expectedBillVersion: couponRaceBill.billVersion }, status: null }),
    ]);
    const outcomes = couponContenders.map(({ response, data }) => [response.status, data]);
    assert.equal(couponContenders.filter(result => result.response.status === 200).length, 1, JSON.stringify(outcomes));
    assert.ok(couponContenders.every(result => [200, 404, 409].includes(result.response.status)), JSON.stringify(outcomes));
    if (couponContenders[0].data.success) {
      assert.equal(await finalizedCoupon(couponRaceId), undefined);
      amounts(await status(couponRace), [20000, 0, 0, 0, 20000]);
    } else {
      assert.equal(JSON.parse((await finalizedCoupon(couponRaceId)).description).forfeited, 10000);
      assert.equal((await first("SELECT status FROM table_sessions WHERE session_id=?", [couponRace.sessionId])).status, "CLOSED");
    }
  }

  const cancelRace = await visit();
  await order(cancelRace, stew, 2);
  const cancelOrder = await order(cancelRace, egg);
  await act(cancelRace, coupon());
  const cancelRaceBill = await status(cancelRace);
  const cancelRaceItem = await first("SELECT order_item_id FROM order_items WHERE order_id=?", [cancelOrder.data.orderId]);
  const settlements = await Promise.all([
    api("/api/order-items/cancellations/batch", { status: null, body: { currentSessionId: cancelRace.sessionId,
      reason: "고객 요청", loginId: tag, pin: "041761", cancellations: [{ orderItemId: cancelRaceItem.order_item_id, qty: 1 }] } }),
    act(cancelRace, { action: "COMPLETE" }, null, cancelRaceBill),
  ]);
  assert.equal(settlements[0].data.success, !settlements[1].success);
  if (settlements[1].success) assert.equal(settlements[1].forfeited, 6000);
  else {
    amounts(await status(cancelRace), [20000, 30000, 20000, 10000, 0]);
    assert.equal((await checkout(cancelRace)).forfeited, 10000);
  }

  const empty = await visit();
  await order(empty, stew, 2);
  await act(empty, coupon());
  const emptyBill = await status(empty);
  const emptyItem = await first(`SELECT i.order_item_id FROM order_items i JOIN orders o USING (order_id)
    WHERE o.session_id=?`, [empty.sessionId]);
  await api("/api/order-items/cancellations/batch", { cookie: hos, body: { currentSessionId: empty.sessionId, reason: "고객 요청", loginId: tag, pin: "041761",
    cancellations: [{ orderItemId: emptyItem.order_item_id, qty: 2 }] } });
  amounts(await status(empty), [0, 30000, 0, 30000, 0]);
  const expired = await checkout(empty);
  assert.equal(expired.forfeited, 30000);
  assert.equal((await first("SELECT status FROM orders WHERE session_id=?", [empty.sessionId])).status, "CANCELLED");
  assert.deepEqual(JSON.parse((await finalizedCoupon(emptyBill.payments[0].paymentId)).description),
    { sessionId: empty.sessionId, face: 30000, applied: 0, forfeited: 30000 });

  const plain = await visit();
  await order(plain, stew);
  await act(plain, { action: "PAY", methodCode: "CASH", amount: 3000 });
  await act(plain, { action: "PAY_OTHER", paymentMethodId: transfer.payment_method_id, inputValue: 2000 });
  amounts(await status(plain), [10000, 0, 0, 0, 5000]);
  await act(plain, { action: "PAY", methodCode: "CARD", amount: 5000 });
  await checkout(plain);

  console.log("PASS HTTP/DB: coupon registration, extra order, QR/HOS, races, refunds review, final forfeiture, sale and receipt, ordinary tenders");

  // Use separate visits so the customer's persisted selection cannot leak from earlier POS actions.
  const partyName = "숨비페이스";
  for (const name of [`  ${partyName}  `, partyName, "홍길동"]) {
    const id = await insert("INSERT INTO customers (name, is_active) VALUES (?,1)", [name]);
    partyCustomerIds.push(id);
  }
  const [sharedCustomer, sameNameCustomer, differentCustomer] = partyCustomerIds;
  const [nine, ten, extra] = [await visit(), await visit(), await visit()];
  const assign = async (visit, id) => api("/api/pos/table-customer", { cookie: otherPos, body: { sessionIds: [visit.sessionId], customerId: id } });
  const expectName = async (visit, expected, cookie = pos) => {
    const { data } = await api(`/api/checkouts?tableId=${visit.tableId}&expectedSessionId=${visit.sessionId}`, { cookie });
    assert.equal(data.displayCustomerName, expected);
    return data;
  };
  await expectName(nine, null);
  await assign(nine, sharedCustomer);
  await assign(ten, sharedCustomer);
  await expectName(nine, partyName);
  await order(nine, stew, 3);
  await order(ten, stew);
  await order(ten, partyItem);
  const group = (await api("/api/table-sessions/party-groups", { body: { tableIds: [nine.tableId, ten.tableId] } })).data;
  assert.ok(group.success);
  partyGroupIds.push(group.groupId);
  const sharedBill = await expectName(nine, partyName, otherPos);
  assert.equal(sharedBill.isPartyBill, true);
  assert.equal(sharedBill.total, 43000);
  await assign(ten, sameNameCustomer);
  assert.equal((await expectName(nine, null)).billVersion, sharedBill.billVersion);
  await assign(ten, null);
  await expectName(nine, null);
  await assign(nine, null);
  await expectName(nine, null);
  await assign(nine, sharedCustomer);
  await assign(ten, sharedCustomer);
  const attach = (groupId) => run("UPDATE table_sessions SET group_id=? WHERE session_id=?", [groupId, extra.sessionId]);
  await assign(extra, sharedCustomer);
  await attach(group.groupId);
  const expandedBill = await expectName(nine, partyName);
  assert.equal(expandedBill.sessionIds.length, 3);
  assert.notEqual(expandedBill.billVersion, sharedBill.billVersion);
  await act(nine, { action: "PAY", methodCode: "CASH", amount: 3000 }, 409, sharedBill);
  assert.equal((await expectName(nine, partyName)).payments.length, 0);
  await assign(extra, differentCustomer);
  await expectName(nine, null);
  await attach(null);
  await expectName(nine, partyName);


  const groupUrl = id => `/api/table-sessions/party-groups/${id}`;
  const patchParty = (party, customerId, status = 200, cookie = pos) => api(groupUrl(party.groupId), {
    method: "PATCH", status, cookie, body: { sessionIds: party.sessionIds, expectedCustomerId: party.customerId, customerId },
  });
  const getParty = async id => (await api(groupUrl(id), { cookie: otherPos })).data.party;
  const unassigned = await getParty(group.groupId);
  assert.equal(unassigned.customerId, null);
  await patchParty(unassigned, sharedCustomer, 401, null);
  await patchParty(unassigned, sharedCustomer, 401, hos);
  const disabledStaff = await insert("INSERT INTO staff (staff_code,name,role,is_active,pos_enabled) VALUES (?,?,'MANAGER',1,0)", [tag + "D", tag + "D"]);
  extraStaffIds.push(disabledStaff);
  await patchParty(unassigned, sharedCustomer, 401, await login("POS", disabledStaff));
  await patchParty(unassigned, Number.MAX_SAFE_INTEGER, 404);
  await assign(ten, differentCustomer);
  let assigned = (await patchParty(unassigned, sharedCustomer)).data.party;
  const display = await expectName(ten, partyName, otherPos);
  assert.equal(display.total, 43000);
  assert.equal(display.billVersion, sharedBill.billVersion);
  assert.equal(display.party.customerId, sharedCustomer);
  assert.equal((await first("SELECT party_customer_id FROM party_groups WHERE group_id=?", [group.groupId])).party_customer_id, sharedCustomer);
  await attach(group.groupId);
  await patchParty(assigned, differentCustomer, 409);
  const expanded = await getParty(group.groupId);
  assert.equal(expanded.customerId, sharedCustomer);
  assert.equal(expanded.sessionIds.length, 3);
  await expectName(extra, partyName);
  await attach(null);
  await expectName(extra, "홍길동");
  assigned = (await patchParty(assigned, differentCustomer)).data.party;
  await patchParty(unassigned, sameNameCustomer, 409);
  await expectName(nine, "홍길동", otherPos);
  assert.deepEqual((await run("SELECT pickup_customer_id FROM table_sessions WHERE session_id IN (?,?) ORDER BY session_id", [nine.sessionId, ten.sessionId])).map(row => row.pickup_customer_id), [sharedCustomer, differentCustomer]);
  await patchParty(assigned, null);
  await expectName(nine, null);
  await assign(ten, sharedCustomer);
  await expectName(nine, partyName);
  const deletedPartyCustomer = await insert("INSERT INTO customers (name,is_active) VALUES (?,1)", [`삭제 시험 ${tag}`]);
  partyCustomerIds.push(deletedPartyCustomer);
  await patchParty(await getParty(group.groupId), deletedPartyCustomer);
  await expectName(nine, `삭제 시험 ${tag}`);
  await run("DELETE FROM customers WHERE customer_id=?", [deletedPartyCustomer]);
  const afterCustomerDelete = await expectName(nine, partyName);
  assert.equal(afterCustomerDelete.party.customerId, null);
  assert.equal(afterCustomerDelete.billVersion, sharedBill.billVersion);

  if (process.argv.includes("--browser")) {
    await withPromotionChrome({ base, cookie: otherPos }, async ({ navigate, wait, click, button, evaluate }) => {
      const path = `/tdkpos?refreshTables=1&selectedTableId=${nine.tableId}`;
      const close = "document.querySelector('button[aria-label=\"결제창 닫기\"]')";
      const label = "document.querySelector('[data-checkout-customer-name]')?.textContent.trim()";
      const picker = "document.querySelector('button[aria-label=\"테이블 고객 선택\"]')";
      const open = () => wait(`(() => { if (${close}) return true; (${button("계산")})?.click(); return false; })()`, "open party checkout");
      const showsName = () => wait(`${label} === "고객 : 숨비페이스"`, "show the shared customer once");
      const hidesName = () => wait(`!!(${picker}) && !(${label})`, "hide the entire customer label");
      await navigate(path);
      await open();
      await showsName();
      await assign(ten, differentCustomer);
      await hidesName();
      await assign(ten, sharedCustomer);
      await showsName();
      await attach(group.groupId);
      await hidesName();
      await attach(null);
      await showsName();
      await click(close);
      await wait(`!(${close})`, "close party checkout");
      await open();
      await showsName();
      await evaluate("location.reload()");
      await wait(`!(${close}) && document.readyState === "complete"`, "reload POS");

      await open();
      await showsName();

      await assign(ten, differentCustomer);
      await hidesName();
      const pick = name => button(name, "document.querySelector('[aria-label=\"고객 목록\"]')");
      const choose = async (action, name) => {
        await wait(`!!(${button(action)})`, action);
        await click(button(action));
        await wait(`!!(${pick(name)})`, "customer is available in the party picker");
        await click(pick(name));
      };
      await choose("일행 고객 지정", partyName);
      await showsName();
      await choose("일행 고객 변경", "홍길동");
      await wait(`${label} === "고객 : 홍길동"`, "changed party customer");
      await evaluate("location.reload()");
      await wait(`!(${close}) && document.readyState === "complete"`, "reload after assigning party customer");
      await open();
      await wait(`${label} === "고객 : 홍길동"`, "party customer survives reload");
      await click(button("일행 고객 변경"));
      await wait(`!!(${button("일행 고객 해제")})`, "clear the party customer");
      await click(button("일행 고객 해제"));
      await hidesName();
      await click(close);
      await wait(`!!(${button("일행 고객 관리")})`, "order summary party control");
      await choose("일행 고객 관리", partyName);
      await open();
      await showsName();
      await patchParty(await getParty(group.groupId), differentCustomer);
      await wait(`${label} === "고객 : 홍길동"`, "another POS updates the open checkout");
      await patchParty(await getParty(group.groupId), null);
      await hidesName();
      await assign(ten, sharedCustomer);
      await showsName();
    });
  }
  await run("UPDATE table_sessions SET group_id=?, status='CLOSED', closed_at=NOW() WHERE session_id=?", [group.groupId, extra.sessionId]);
  await expectName(nine, partyName);
  const completionAssignment = (await patchParty(await getParty(group.groupId), sharedCustomer)).data.party;
  const receiptTotal = sharedBill.total;
  await act(nine, { action: "PAY", methodCode: "CASH", amount: 3000 });
  const partial = await expectName(ten, partyName);
  assert.equal(partial.remaining, receiptTotal - 3000);
  assert.equal(partial.payments[0].customerId, null);
  await act(nine, { action: "PAY", methodCode: "CARD", amount: receiptTotal - 3000 });
  const result = await checkout(nine);
  assert.equal(result.completedCheckoutIds.length, 1);
  await receiptFor(result.completedCheckoutIds[0], receiptTotal, [["CASH", 3000], ["CARD", receiptTotal - 3000]]);
  const partySale = (await api(`/api/sales?checkoutId=${result.completedCheckoutIds[0]}`)).data.sale;
  assert.deepEqual([partySale.totalAmount, partySale.approvedAmount], [receiptTotal, receiptTotal]);
  assert.equal(partySale.items.reduce((sum, item) => sum + item.amount, 0), receiptTotal);
  for (const visit of [nine, ten]) {
    assert.equal((await first("SELECT pickup_customer_id FROM table_sessions WHERE session_id=?", [visit.sessionId])).pickup_customer_id, sharedCustomer);
  }

  await patchParty(completionAssignment, null, 409);
  const newerNine = await openVisit(nine);
  const newerTen = await openVisit(ten);
  await api(`/api/checkouts?tableId=${nine.tableId}&expectedSessionId=${nine.sessionId}`, { status: 404 });
  const newGroup = (await api("/api/table-sessions/party-groups", { body: { tableIds: [nine.tableId, ten.tableId] } })).data;
  partyGroupIds.push(newGroup.groupId);
  assert.notEqual(newGroup.groupId, group.groupId);
  await expectName(newerNine, null);
  await expectName(newerTen, null);
  assert.equal((await getParty(newGroup.groupId)).customerId, null);
  await order(newerNine, stew);
  await patchParty(await getParty(newGroup.groupId), differentCustomer);
  const addition = await makeTable();
  const copied = await api(`/api/table-sessions/${newerNine.sessionId}/copy-orders`, { body: { destinationTableIds: [addition.tableId] } });
  assert.ok(copied.data.success);
  const addedSession = await first("SELECT session_id,group_id,pickup_customer_id FROM table_sessions WHERE table_id=? AND status='OPEN'", [addition.tableId]);
  const addedVisit = { ...addition, sessionId: addedSession.session_id };
  visits.push(addedVisit);
  assert.equal(addedSession.group_id, newGroup.groupId);
  assert.equal(addedSession.pickup_customer_id, null);
  assert.equal((await expectName(addedVisit, "홍길동")).total, 20000);

  const [releaseA, releaseB] = [await visit(), await visit()];
  await assign(releaseA, sharedCustomer);
  await assign(releaseB, differentCustomer);
  await order(releaseA, stew);
  await order(releaseB, egg);
  const release = (await api("/api/table-sessions/party-groups", { body: { tableIds: [releaseA.tableId, releaseB.tableId] } })).data;
  partyGroupIds.push(release.groupId);
  await expectName(releaseA, null);
  const releasing = (await patchParty(await getParty(release.groupId), sharedCustomer)).data.party;
  const [partyRace, released] = await Promise.all([
    patchParty(releasing, differentCustomer, null, otherPos),
    api(groupUrl(release.groupId), { method: "DELETE", body: {} }),
  ]);
  assert.ok([200, 409].includes(partyRace.response.status));
  assert.ok(released.data.success);
  await patchParty(releasing, null, 409);
  assert.equal((await first("SELECT party_customer_id FROM party_groups WHERE group_id=?", [release.groupId])).party_customer_id, null);
  const releasedGroup = await first("SELECT status,released_at FROM party_groups WHERE group_id=?", [release.groupId]);
  assert.equal(releasedGroup.status, "RELEASED");
  assert.ok(releasedGroup.released_at);
  const events = await run("SELECT description FROM audit_logs WHERE entity_type='PARTY_GROUP' AND entity_id=? ORDER BY audit_log_id", [release.groupId]);
  assert.deepEqual(JSON.parse(events.at(-1).description), {
    previousCustomerId: partyRace.response.status === 200 ? differentCustomer : sharedCustomer, customerId: null, reason: "PARTY_RELEASE",
  });
  assert.equal((await expectName(releaseA, partyName)).isPartyBill, false);
  await expectName(releaseB, "홍길동");
  if (process.argv.includes("--browser")) {
    await withPromotionChrome({ base, cookie: otherPos }, async ({ navigate, wait, button }) => {
      const close = "document.querySelector('button[aria-label=\"결제창 닫기\"]')";
      const label = "document.querySelector('[data-checkout-customer-name]')?.textContent.trim()";
      for (const [visit, name] of [[releaseA, partyName], [releaseB, "홍길동"]]) {
        await navigate(`/tdkpos?refreshTables=1&selectedTableId=${visit.tableId}`);
        await wait(`(() => { if (${close}) return true; (${button("계산")})?.click(); return false; })()`, "open an individual checkout after release");
        await wait(`${label} === ${JSON.stringify(`고객 : ${name}`)} && !( ${button("일행 고객 지정")} || ${button("일행 고객 변경")} )`, "original customer after party release");
      }
    });
  }
  console.log("PASS party assignment: create, update, clear, authorization, stale membership, cross-POS, release race, audit, closed bill and new group");
  console.log("PASS party customer display: single, same and differing IDs, missing, same name, whitespace, membership, separate POS and closed visit");
} finally {
  try {
    await db.beginTransaction();
    for (const table of tables.filter(table => table.qrCode)) {
      await run("DELETE FROM audit_logs WHERE entity_type='QR_CODE' AND entity_id=? AND action_type IN ('QR_ACCESS_ISSUED','QR_ACCESS_REUSED','QR_ACCESS_FAILED')", [table.qrCode]);
      await run("DELETE FROM qr_table_order_claims WHERE table_id=?", [table.tableId]);
      await run("DELETE i FROM qr_order_items i JOIN qr_orders q USING(qr_order_id) JOIN qr_sessions s USING(qr_session_id) WHERE s.table_id=?", [table.tableId]);
      await run("DELETE q FROM qr_orders q JOIN qr_sessions s USING(qr_session_id) WHERE s.table_id=?", [table.tableId]);
      await run("DELETE FROM qr_sessions WHERE table_id=?", [table.tableId]);
      await run("DELETE FROM qr_table_links WHERE qr_code_id=?", [table.qrCode]);
      await run("DELETE FROM qr_codes WHERE qr_code_id=?", [table.qrCode]);
    }
    for (const visit of visits) {
      const bySession = `SELECT DISTINCT ci.checkout_id FROM checkout_items ci JOIN order_items oi USING (order_item_id)
        JOIN orders o USING (order_id) WHERE o.session_id=?
        UNION SELECT p.checkout_id FROM payments p JOIN payment_session_allocations a USING (payment_id)
        WHERE a.session_id=?`;
      const checkouts = await run(bySession, [visit.sessionId, visit.sessionId]);
      for (const { checkout_id: id } of checkouts) {
        const paymentIds = "SELECT payment_id FROM payments WHERE checkout_id=?";
        await run("DELETE FROM audit_logs WHERE entity_id=? AND entity_type='GENERAL_RECEIPT'", [id]);
        await run(`DELETE FROM audit_logs WHERE action_type='VISIT_COUPON_FINALIZED' AND entity_type='PAYMENT' AND entity_id IN (${paymentIds})`, [id]);
        await run(`DELETE FROM customer_prepaid_ledger WHERE reverses_ledger_id IS NOT NULL AND payment_id IN (${paymentIds})`, [id]);
        await run(`DELETE FROM customer_prepaid_ledger WHERE payment_id IN (${paymentIds})`, [id]);
        await run(`DELETE FROM payment_other_details WHERE payment_id IN (${paymentIds})`, [id]);
        await run(`DELETE FROM payment_session_allocations WHERE payment_id IN (${paymentIds})`, [id]);
        await run("DELETE FROM payments WHERE checkout_id=?", [id]);
        await run("DELETE FROM checkout_items WHERE checkout_id=?", [id]);
        await run("DELETE FROM checkouts WHERE checkout_id=?", [id]);
      }
      await run("DELETE c FROM order_item_cancellations c JOIN order_items i USING(order_item_id) JOIN orders o USING(order_id) WHERE o.session_id=?", [visit.sessionId]);
      await run("DELETE i FROM order_items i JOIN orders o USING(order_id) WHERE o.session_id=?", [visit.sessionId]);
      await run("DELETE FROM orders WHERE session_id=?", [visit.sessionId]);
      await run("DELETE FROM table_sessions WHERE session_id=? AND table_id=?", [visit.sessionId, visit.tableId]);
    }
    for (const id of partyGroupIds) {
      await run("DELETE FROM audit_logs WHERE entity_type='PARTY_GROUP' AND action_type='PARTY_CUSTOMER_CHANGED' AND entity_id=?", [id]);
      await run("DELETE FROM party_groups WHERE group_id=? AND created_by_staff_id=?", [id, staffId]);
    }
    for (const id of partyCustomerIds) await run("DELETE FROM customers WHERE customer_id=?", [id]);
    for (const table of tables) await run("DELETE FROM dining_tables WHERE table_id=? AND table_no=?", [table.tableId, table.name]);
    for (const id of menuIds) await run("DELETE FROM menus WHERE menu_id=? AND LEFT(menu_code,?)=?", [id, tag.length, tag]);
    if (customerId) await run("DELETE FROM customers WHERE customer_id=? AND name=?", [customerId, tag]);
    for (const id of loginIds) await run("DELETE FROM staff_sessions WHERE staff_session_id=?", [id]);
    for (const id of trustIds) await run("DELETE FROM program_trust_tokens WHERE token_id=?", [id]);
    for (const id of extraStaffIds) await run("DELETE FROM staff WHERE staff_id=?", [id]);
    if (staffId) await run("DELETE FROM staff WHERE staff_id=? AND staff_code=?", [staffId, tag]);
    await db.commit();
    console.log("PASS cleanup: isolated test records removed");
  } catch (error) {
    await db.rollback();
    throw error;
  } finally {
    await db.end();
  }
}
