import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID, scryptSync } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const base = new URL(process.env.TDK_PROMOTION_TEST_BASE_URL ?? "http://localhost:3000");
assert.ok(["localhost", "127.0.0.1"].includes(base.hostname) && base.href === base.origin + "/" && base.protocol === "http:");
const tag = "ZZP3" + randomBytes(5).toString("hex");
const hash = value => createHash("sha256").update(value).digest("hex");
const api = "/api/pos/qr-table-orders";
const sessionPath = id => `/api/table-sessions/${id}/orders`;

async function call(path, { cookie, body, method = body ? "POST" : "GET", status = 200 } = {}) {
  const response = await fetch(new URL(path, base), {
    method, redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(30000),
    headers: { ...(cookie && { cookie }), ...(body && { origin: base.origin, "content-type": "application/json" }) },
    body: body && JSON.stringify(body),
  });
  const data = await response.clone().json().catch(() => null);
  if (status !== null) assert.equal(response.status, status, `${method} ${path} ${JSON.stringify(data)}`);
  return { response, data };
}

assert.equal((await call("/api/db-test")).data.result[0].database_name.toUpperCase(), "TDK_POS_TEST");
const db = await mysql.createConnection({
  host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST",
});
const query = async (sql, args = []) => (await db.execute(sql, args))[0];
const first = async (sql, args = []) => (await query(sql, args))[0];
const inserted = async (sql, args = []) => Number((await query(sql, args)).insertId);
const tables = [];
const menus = [];
const customers = [];
const partyGroupIds = [];
const staffSessions = [];
const trustIds = [];
let staffId;
let openingFundId = null;
let openingBusinessDate = null;

async function credential(program, sessionType) {
  const trust = randomBytes(32).toString("base64url");
  const session = (program === "ADM" ? "admin." : "") + randomBytes(32).toString("base64url");
  const trustId = await inserted("INSERT INTO program_trust_tokens (program,token_hash,enrolled_by_staff_id) VALUES (?,?,?)",
    [program, hash(trust), staffId]);
  trustIds.push(trustId);
  staffSessions.push(await inserted("INSERT INTO staff_sessions (staff_id,trust_token_id,session_token_hash,session_type,status) VALUES (?,?,?,?,'ACTIVE')",
    [staffId, trustId, hash(session), sessionType]));
  return `tdk_${program === "ADM" ? "admin" : program.toLowerCase()}_session=${session}; tdk_${program.toLowerCase()}_trust_${trustId}=${trust}`;
}

async function table(open = true) {
  const tableNo = tag + tables.length;
  const id = await inserted("INSERT INTO dining_tables (table_no,capacity,is_active) VALUES (?,8,1)", [tableNo]);
  const value = { id, tableNo };
  tables.push(value);
  if (open) value.sessionId = await inserted("INSERT INTO table_sessions (table_id,status,session_kind,opened_by_staff_id) VALUES (?,'OPEN','DINE_IN',?)",
    [id, staffId]);
  return value;
}

async function qrCustomer(table) {
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  const identifier = Array.from(randomBytes(16), byte => alphabet[byte % alphabet.length]).join("");
  table.qrCode = await inserted(`INSERT INTO qr_codes (identifier,management_number,target_type,status,created_by_staff_id)
    VALUES (?,?,'TABLE_ORDER','IN_USE',?)`, [identifier, "P3" + table.tableNo, staffId]);
  await inserted("INSERT INTO qr_table_links (qr_code_id,table_id,assigned_by_staff_id) VALUES (?,?,?)", [table.qrCode, table.id, staffId]);
  const { response } = await call(`/tdkqrs/${identifier}`, { status: null });
  assert.ok(response.status === 302 || response.status === 307);
  assert.equal(new URL(response.headers.get("location"), base).pathname, "/qrorder/order");
  const cookie = response.headers.getSetCookie().find(value => value.startsWith("tdkon_qr_session="))?.split(";")[0];
  assert.ok(cookie, "The QR entry route must issue a test customer session");
  table.customer = (await first("SELECT qr_session_id FROM qr_sessions WHERE table_id=? ORDER BY qr_session_id DESC LIMIT 1", [table.id])).qr_session_id;
  return cookie;
}

// Seed the first pending row to keep the restaurant-wide QR auth settings and TV code out of this test.
async function pending(table, menuId, name, qty, price = 1000) {
  const order = await inserted(`INSERT INTO qr_orders (qr_session_id,client_request_id,status,subtotal_amount,total_amount)
    VALUES (?,?,'PENDING',?,?)`, [table.customer, randomUUID(), qty * price, qty * price]);
  await inserted(`INSERT INTO qr_order_items (qr_order_id,menu_id,item_name,qty,unit_price,total_amount)
    VALUES (?,?,?,?,?,?)`, [order, menuId, name, qty, price, qty * price]);
  return order;
}

const events = sessionId => query(`SELECT request_key,rule_snapshot,price_snapshot,discount_delta,discounted_quantity
  FROM promotion_events WHERE session_id=? ORDER BY event_id`, [sessionId]);
async function concurrently(operations) {
  const results = await Promise.allSettled(operations);
  const firstFailure = results.find(result => result.status === "rejected");
  if (firstFailure) throw firstFailure.reason;
  return results.map(result => result.value);
}

try {
  assert.equal((await first("SELECT DATABASE() AS name")).name.toUpperCase(), "TDK_POS_TEST");
  const salt = randomBytes(16).toString("hex");
  const pinHash = `scrypt$16384$8$1$${salt}$${scryptSync("019374", salt, 64).toString("hex")}`;
  staffId = await inserted(`INSERT INTO staff (staff_code,name,employee_pin_hash,role,is_active,pos_enabled,hos_enabled,admin_enabled)
    VALUES (?,?,?,'MANAGER',1,1,1,1)`, [tag, tag, pinHash]);
  const openingSetting = await first("SELECT setting_value FROM system_settings WHERE setting_key='business_opening_cash_enabled'");
  if (openingSetting?.setting_value === "1") {
    openingBusinessDate = (await first("SELECT DATE_FORMAT(CURRENT_DATE(), '%Y-%m-%d') AS businessDate")).businessDate;
    const existingOpening = await first("SELECT cash_opening_fund_id FROM cash_opening_funds WHERE business_date=?", [openingBusinessDate]);
    if (!existingOpening) openingFundId = await inserted(
      "INSERT INTO cash_opening_funds (business_date,created_by_staff_id,updated_by_staff_id) VALUES (?,?,?)",
      [staffId, staffId, staffId],
    );
  }
  const pos = await credential("POS", "POS");
  const secondPos = await credential("POS", "POS");
  const hos = await credential("HOS", "HOS");
  const admin = await credential("ADM", "ADMIN");
  const category = await first("SELECT category_id FROM menu_categories WHERE is_active=1 ORDER BY category_id LIMIT 1");
  const seaweed = `도시락김 ${tag}`;
  for (const [code, name, price] of [["A", seaweed, 1000], ["B", `흑돼지김치찌개 ${tag}`, 10000]]) {
    menus.push(await inserted(`INSERT INTO menus (menu_code,pos_name,category_id,price,is_active,is_qr_visible,kds_visible)
      VALUES (?,?,?,?,1,1,0)`, [tag + code, name, category.category_id, price]));
  }
  const [menuId, stewId] = menus;
  const config = { name: tag + " 2+1", menuId, kind: "N_PLUS_M", buyQuantity: 2, rewardQuantity: 1,
    enabled: true, startsAt: null, endsAt: null };
  let rule = (await call("/api/admin/promotions", { cookie: admin, body: config, status: 201 })).data.promotion;
  const extraMenuId = await inserted(`INSERT INTO menus (menu_code,pos_name,category_id,price,is_active,is_qr_visible,kds_visible)
    VALUES (?,?,?,1000,1,1,0)`, [tag + "C", `추가행사메뉴 ${tag}`, category.category_id]);
  menus.push(extraMenuId);
  await call("/api/admin/promotions", { cookie: admin, body: {
    name: tag + " 1+1", menuId: extraMenuId, kind: "N_PLUS_M", buyQuantity: 1, rewardQuantity: 1,
    enabled: true, startsAt: null, endsAt: null,
  }, status: 201 });
  const revise = async changes => {
    rule = (await call(`/api/admin/promotions/${rule.id}`, {
      cookie: admin, method: "PATCH", body: { ...changes, revision: rule.revision },
    })).data.promotion;
    return rule;
  };
  const order = async (sessionId, items, requestId = randomUUID(), status = 200) => (await call(sessionPath(sessionId), {
    cookie: pos, body: { requestId, items }, status,
  })).data;
  const sea = (qty, isComplimentary = false) => ({ menuId, qty, isComplimentary });
  const extra = qty => ({ menuId: extraMenuId, qty });
  const approve = async (id, status = 200) => (await call(api, {
    cookie: hos, method: "PATCH", body: { qrOrderId: id, action: "ACCEPT" }, status,
  })).data;
  const summary = async id => (await call(sessionPath(id), { cookie: pos })).data.promotion;
  const readBill = async (visit, cookie = pos) => (await call(
    `/api/checkouts?tableId=${visit.id}&expectedSessionId=${visit.sessionId}`, { cookie })).data;
  const act = (visit, bill, body, status = 200, cookie = pos) => call("/api/checkouts", { cookie, status, body: {
    tableId: visit.id, expectedSessionId: visit.sessionId, expectedBillVersion: bill.billVersion, ...body,
  } });
  const cash = amount => ({ action: "PAY", methodCode: "CASH", amount });
  const card = amount => ({ action: "PAY", methodCode: "CARD", amount });
  const complete = { action: "COMPLETE" };
  const cancelQty = async (visit, orderId, qty) => {
    const row = await first("SELECT order_item_id FROM order_items WHERE order_id=? AND menu_id=?", [orderId, menuId]);
    return call("/api/order-items/cancellations/batch", { cookie: pos, body: {
      currentSessionId: visit.sessionId, reason: "고객 요청", cancellations: [{ orderItemId: row.order_item_id, qty }],
    } });
  };
  const group = async visits => {
    const { data } = await call("/api/table-sessions/party-groups", { cookie: pos, body: { tableIds: visits.map(visit => visit.id) } });
    partyGroupIds.push(data.groupId);
    return `/api/table-sessions/party-groups/${data.groupId}`;
  };
  const releaseGroup = (path, status = 200) => call(path, { method: "DELETE", body: {}, status, cookie: secondPos });
  const verifySale = async (id, amounts, tenders) => {
    const { data: { sale } } = await call(`/api/sales?checkoutId=${id}`, { cookie: pos });
    const { data: { receipt } } = await call("/api/sales", { cookie: pos, body: { checkoutId: id } });
    assert.deepEqual([sale.subtotalAmount, sale.discountAmount, sale.totalAmount, sale.approvedAmount], [...amounts, amounts[2]]);
    assert.deepEqual([receipt.subtotalAmount, receipt.discountAmount, receipt.totalAmount], amounts);
    assert.deepEqual(receipt.payments.map(row => [row.methodCode, row.amount]), tenders);
    assert.deepEqual(sale.payments.filter(row => row.status === "APPROVED").map(row => [row.methodCode, row.appliedAmount]), tenders);
    return sale;
  };

  const main = await table();
  const customer = await qrCustomer(main);
  const idempotencyKey = randomUUID();
  const initial = [{ menuId: stewId, qty: 1 }, sea(1)];
  const retries = await concurrently([order(main.sessionId, initial, idempotencyKey), order(main.sessionId, initial, idempotencyKey)]);
  assert.equal(retries[0].orderId, retries[1].orderId);
  assert.deepEqual(retries.map(result => result.duplicate).sort(), [false, true]);
  await order(main.sessionId, [sea(2)], idempotencyKey, 409);
  assert.equal((await events(main.sessionId)).length, 1);
  assert.equal((await summary(main.sessionId)).discount, 0);
  const qrCart = [{ menuId, qty: 2, options: [] }];
  const qrPreview = await call("/api/qr/table-orders", { cookie: customer, body: { previewPromotion: true, cart: qrCart } });
  assert.equal(qrPreview.data.preview[0].quantity, 3);
  assert.equal(qrPreview.data.preview[0].additionalDiscount, 1000);
  assert.equal((await first("SELECT COUNT(*) AS n FROM qr_orders WHERE qr_session_id=?", [main.customer])).n, 0);
  const qr = await pending(main, menuId, seaweed, 2);
  await inserted(`INSERT INTO qr_table_order_claims (table_id,representative_qr_session_id,first_qr_order_id,table_session_id,state)
    VALUES (?,?,?,?,'PENDING')`, [main.id, main.customer, qr, main.sessionId]);
  const rejected = await pending(main, menuId, seaweed, 9);
  await call(api, { cookie: hos, method: "PATCH", body: { qrOrderId: rejected, action: "REJECT" } });
  const hosPreview = await call(api + `?promotionOrderId=${qr}`, { cookie: hos });
  assert.equal(hosPreview.data.preview[0].additionalDiscount, 1000);
  assert.equal((await events(main.sessionId)).length, 1, "pending, rejected and previews must not create events");
  if (process.argv.includes("--browser")) {
    await withPromotionChrome({ base, cookie: `${customer}; ${hos}` }, async ({ navigate, wait, click, button }) => {
      await navigate("/qrorder/order");
      const addSeaweed = `[...document.querySelectorAll("button[aria-label]")].find(b =>
        b.getAttribute("aria-label") === ${JSON.stringify(seaweed + " 장바구니에 담기")} && !b.disabled)`;
      await wait(`!!(${addSeaweed})`, "QR seaweed menu");
      await click(addSeaweed);
      await click(addSeaweed);
      await click("document.querySelector('[data-qr-cart-sheet] button[aria-expanded]')");
      await wait(`document.querySelector("[data-qr-promotion-preview]")?.textContent.includes("1,000원")`, "QR draft promotion");
      await navigate("/tdkhos");
      const qrTab = `document.querySelector('button[aria-label="QR주문"]')`;
      await wait(`(() => {
        if (document.querySelector("[data-hos-qr-pending-orders]")) return true;
        (${qrTab})?.click();
        return false;
      })()`, "HOS QR tab");
      const pendingCard = `[...document.querySelectorAll("[data-hos-qr-pending-orders] article")].find(e => e.textContent.includes(${JSON.stringify(main.tableNo)}))`;
      await wait(`!!(${pendingCard})`, "HOS pending order");
      await click(button("예상 행사 할인 확인", pendingCard));
      await wait(`document.querySelector("[data-hos-promotion-preview]")?.textContent.includes("1,000원")`, "HOS expected added discount");
    });
    console.log("PASS Chrome: QR cart and HOS pending promotion preview");
  }
  const decisions = await Promise.all([approve(qr, null), approve(qr, null)]);
  assert.equal(decisions.filter(result => result.success).length, 1);
  assert.equal((await summary(main.sessionId)).discount, 1000);
  const qrStatus = (await call("/api/qr/order-auth", { cookie: customer })).data;
  if (qrStatus.availability.allowed && !qrStatus.authUnavailable) {
    assert.equal(qrStatus.representativeState, "OWN_CONFIRMED");
    const send = { requestId: randomUUID(), cart: [{ menuId, qty: 1, options: [] }] };
    const submitted = await call("/api/qr/table-orders", { cookie: customer, body: send, status: 201 });
    const repeat = await call("/api/qr/table-orders", { cookie: customer, body: send });
    assert.equal(repeat.data.qrOrderId, submitted.data.qrOrderId);
    assert.equal(repeat.data.duplicate, true);
    await call(api, { cookie: hos, method: "PATCH", body: { qrOrderId: submitted.data.qrOrderId, action: "REJECT" } });
    console.log("PASS QR submission and request retry through customer API");
  } else {
    console.log("SKIP customer submission: the development QR ordering or authentication configuration is unavailable");
  }
  const third = await order(main.sessionId, [sea(3)]);
  const snapshot = await summary(main.sessionId);
  assert.deepEqual([snapshot.gross, snapshot.discount, snapshot.expectedAmount], [16000, 2000, 14000]);
  const acceptedQrBill = (await call(`/api/checkouts?tableId=${main.id}&expectedSessionId=${main.sessionId}`, { cookie: pos })).data;
  assert.deepEqual([acceptedQrBill.gross, acceptedQrBill.total,
    acceptedQrBill.discounts.reduce((sum, discount) => sum + discount.amount, 0)], [16000, 14000, 2000]);
  const ledger = await events(main.sessionId);
  assert.deepEqual(ledger.map(event => Number(event.discount_delta)), [0, 1000, 1000]);
  assert.deepEqual(ledger.map(event => JSON.parse(event.price_snapshot).quantity), [1, 3, 6]);
  assert.equal(JSON.parse(ledger[2].price_snapshot).orderItemIds.length, 1);
  const bill = await first("SELECT SUM(total_amount) AS total,SUM(discount_amount) AS discount FROM orders WHERE session_id=?", [main.sessionId]);
  assert.deepEqual([Number(bill.total), Number(bill.discount)], [16000, 0]);
  assert.equal((await first(`SELECT COUNT(*) AS n FROM checkout_items ci JOIN order_items oi USING (order_item_id)
    JOIN orders o USING (order_id) WHERE o.session_id=?`, [main.sessionId])).n, 0);
  const settlementVisit = await table();
  const settlementOrder = await order(settlementVisit.sessionId, [sea(3)]);
  await call(`/api/table-sessions/${settlementVisit.sessionId}/discounts`, { cookie: pos,
    body: { discounts: [{ type: "AMOUNT", amount: 250 }] } });
  const checkoutPath = `/api/checkouts?tableId=${settlementVisit.id}&expectedSessionId=${settlementVisit.sessionId}`;
  const checkoutState = (await call(checkoutPath, { cookie: pos })).data;
  assert.deepEqual([checkoutState.gross, checkoutState.total], [3000, 1750]);
  assert.equal(checkoutState.discounts.reduce((sum, discount) => sum + discount.amount, 0), 1250);
  const firstPayment = await call("/api/checkouts", { cookie: pos, body: {
    tableId: settlementVisit.id, expectedSessionId: settlementVisit.sessionId, action: "PAY",
    methodCode: "CASH", amount: 500, expectedBillVersion: checkoutState.billVersion,
  } });
  assert.equal(firstPayment.data.success, true, JSON.stringify(firstPayment.data));
  const partialState = (await call(checkoutPath, { cookie: pos })).data;
  assert.deepEqual([partialState.total, partialState.paid, partialState.remaining], [1750, 500, 1250]);
  const [cancelItem] = await query("SELECT order_item_id FROM order_items WHERE order_id=? AND menu_id=?", [settlementOrder.orderId, menuId]);
  const cancellation = await call("/api/order-items/cancellations/batch", { cookie: pos, body: {
    currentSessionId: settlementVisit.sessionId, reason: "고객 요청",
    cancellations: [{ orderItemId: cancelItem.order_item_id, qty: 1 }],
  } });
  assert.equal(cancellation.data.success, true, JSON.stringify(cancellation.data));
  const cancelledState = (await call(checkoutPath, { cookie: pos })).data;
  assert.deepEqual([cancelledState.gross, cancelledState.discounts.reduce((sum, discount) => sum + discount.amount, 0), cancelledState.total,
    cancelledState.paid, cancelledState.remaining], [2000, 250, 1750, 500, 1250]);
  await order(settlementVisit.sessionId, [sea(2)]);
  const updatedState = (await call(checkoutPath, { cookie: pos })).data;
  assert.deepEqual([updatedState.gross, updatedState.total, updatedState.paid, updatedState.remaining], [4000, 2750, 500, 2250]);
  const payment = await call("/api/checkouts", { cookie: pos, body: {
    tableId: settlementVisit.id, expectedSessionId: settlementVisit.sessionId, action: "PAY",
    methodCode: "CASH", amount: 2250, expectedBillVersion: updatedState.billVersion,
  } });
  assert.equal(payment.data.success, true, JSON.stringify(payment.data));
  const [settlementCheckout] = await query(`SELECT DISTINCT c.checkout_id FROM checkouts c
    JOIN checkout_items ci USING (checkout_id) JOIN order_items oi USING (order_item_id)
    JOIN orders o USING (order_id) WHERE o.session_id=?`, [settlementVisit.sessionId]);
  assert.ok(settlementCheckout, "The promotion payment must create a checkout record");
  const sale = (await call(`/api/sales?checkoutId=${settlementCheckout.checkout_id}`, { cookie: pos })).data.sale;
  assert.deepEqual([sale.subtotalAmount, sale.discountAmount, sale.totalAmount, sale.approvedAmount], [4000, 1250, 2750, 2750]);
  assert.equal(sale.items.reduce((sum, item) => sum + item.qty, 0), 4);
  assert.equal(sale.discounts.reduce((sum, discount) => sum + discount.amount, 0), 1250);
  const receipt = (await call("/api/sales", { cookie: pos, method: "POST", body: { checkoutId: settlementCheckout.checkout_id } })).data.receipt;
  assert.deepEqual([receipt.subtotalAmount, receipt.discountAmount, receipt.totalAmount], [4000, 1250, 2750]);
  assert.equal(receipt.discounts.reduce((sum, discount) => sum + discount.amount, 0), 1250);
  console.log("PASS stage 4 API: manual and promotion discounts, partial payment, cancellation, order addition, sale and receipt agree at 4,000 - 1,250 = 2,750");
  const couponVisit = await table();
  await order(couponVisit.sessionId, [sea(3)]);
  const couponCustomerId = await inserted(`INSERT INTO customers (name,is_payment_managed,uses_fixed_coupon,fixed_coupon_amount,
    fixed_coupon_balance_policy,fixed_coupon_cash_change_enabled,auto_complete_payment,auto_print_sign_receipt)
    VALUES (?,1,1,15000,'FORFEIT',0,0,0)`, [tag + " coupon"]);
  customers.push(couponCustomerId);
  const couponPath = `/api/checkouts?tableId=${couponVisit.id}&expectedSessionId=${couponVisit.sessionId}`;
  const couponBill = (await call(couponPath, { cookie: pos })).data;
  assert.deepEqual([couponBill.gross, couponBill.total], [3000, 2000]);
  const couponPayment = await call("/api/checkouts", { cookie: pos, body: {
    tableId: couponVisit.id, expectedSessionId: couponVisit.sessionId, action: "PAY_CUSTOMER",
    customerId: couponCustomerId, amount: 30000, couponQuantity: 2, requestKey: randomUUID(),
    expectedBillVersion: couponBill.billVersion,
  } });
  assert.equal(couponPayment.data.success, true, JSON.stringify(couponPayment.data));
  const couponState = (await call(couponPath, { cookie: pos })).data;
  assert.deepEqual([couponState.total, couponState.coupon.face, couponState.coupon.applied,
    couponState.coupon.unused, couponState.remaining], [2000, 30000, 2000, 28000, 0]);
  const couponComplete = await call("/api/checkouts", { cookie: pos, body: {
    tableId: couponVisit.id, expectedSessionId: couponVisit.sessionId, action: "COMPLETE",
    expectedBillVersion: couponState.billVersion,
  } });
  assert.equal(couponComplete.data.success, true, JSON.stringify(couponComplete.data));
  const [couponCheckout] = await query(`SELECT DISTINCT c.checkout_id FROM checkouts c
    JOIN checkout_items ci USING (checkout_id) JOIN order_items oi USING (order_item_id)
    JOIN orders o USING (order_id) WHERE o.session_id=?`, [couponVisit.sessionId]);
  const couponSale = (await call(`/api/sales?checkoutId=${couponCheckout.checkout_id}`, { cookie: pos })).data.sale;
  assert.deepEqual([couponSale.subtotalAmount, couponSale.discountAmount, couponSale.totalAmount,
    couponSale.approvedAmount], [3000, 1000, 2000, 2000]);
  const couponReceipt = (await call("/api/sales", { cookie: pos, method: "POST",
    body: { checkoutId: couponCheckout.checkout_id } })).data.receipt;
  assert.deepEqual([couponReceipt.subtotalAmount, couponReceipt.discountAmount, couponReceipt.totalAmount], [3000, 1000, 2000]);
  console.log("PASS stage 4 coupon: promotion-adjusted 2,000 total used 2,000 from a 30,000 coupon; 28,000 unused");
  const partyPromoVisit = await table();
  const partyPlainVisit = await table();
  await order(partyPromoVisit.sessionId, [sea(3)]);
  await order(partyPlainVisit.sessionId, [{ menuId: stewId, qty: 1 }]);
  const party = await call("/api/table-sessions/party-groups", { cookie: pos,
    body: { tableIds: [partyPromoVisit.id, partyPlainVisit.id] } });
  assert.equal(party.data.success, true, JSON.stringify(party.data));
  partyGroupIds.push(party.data.groupId);
  const partyBill = (await call(`/api/checkouts?tableId=${partyPromoVisit.id}&expectedSessionId=${partyPromoVisit.sessionId}`, { cookie: pos })).data;
  assert.equal(partyBill.isPartyBill, true);
  assert.deepEqual([partyBill.gross, partyBill.total,
    partyBill.discounts.reduce((sum, discount) => sum + discount.amount, 0)], [13000, 12000, 1000]);
  assert.equal(partyBill.sessionIds.length, 2);
  const partyPayment = await call("/api/checkouts", { cookie: pos, body: {
    tableId: partyPromoVisit.id, expectedSessionId: partyPromoVisit.sessionId, action: "PAY",
    methodCode: "CASH", amount: 12000, expectedBillVersion: partyBill.billVersion,
  } });
  assert.equal(partyPayment.data.success, true, JSON.stringify(partyPayment.data));
  assert.equal(partyPayment.data.completed, true);
  const [partyCheckout] = await query(`SELECT DISTINCT c.checkout_id FROM checkouts c
    JOIN checkout_items ci USING (checkout_id) JOIN order_items oi USING (order_item_id)
    JOIN orders o USING (order_id) WHERE o.session_id IN (?,?)`, [partyPromoVisit.sessionId, partyPlainVisit.sessionId]);
  assert.ok(partyCheckout, "The grouped promotion payment must create a checkout record");
  const partySale = (await call(`/api/sales?checkoutId=${partyCheckout.checkout_id}`, { cookie: pos })).data.sale;
  assert.deepEqual([partySale.subtotalAmount, partySale.discountAmount, partySale.totalAmount, partySale.approvedAmount], [13000, 1000, 12000, 12000]);
  assert.deepEqual(partySale.discounts.map(discount => discount.amount), [1000]);
  const partyReceipt = (await call("/api/sales", { cookie: pos, method: "POST",
    body: { checkoutId: partyCheckout.checkout_id } })).data.receipt;
  assert.deepEqual([partyReceipt.subtotalAmount, partyReceipt.discountAmount, partyReceipt.totalAmount], [13000, 1000, 12000]);
  const partyAllocations = await query(`SELECT a.session_id, SUM(a.applied_amount) AS paid
    FROM payments p JOIN payment_session_allocations a USING (payment_id) WHERE p.checkout_id=? GROUP BY a.session_id ORDER BY a.session_id`, [partyCheckout.checkout_id]);
  assert.deepEqual(partyAllocations.map(row => [Number(row.session_id), Number(row.paid)]),
    [[partyPromoVisit.sessionId, 2000], [partyPlainVisit.sessionId, 10000]]);
  console.log("PASS stage 4 party payment: 13,000 gross - 1,000 session-scoped promotion = 12,000; sale and session allocations agree");
  const couponRegistration = () => ({ action: "PAY_CUSTOMER", customerId: couponCustomerId,
    amount: 30000, couponQuantity: 2, requestKey: randomUUID() });
  for (const scenario of [
    { name: "add three", initial: 0, change: visit => order(visit.sessionId, [sea(3)]), amounts: [23000, 1000, 22000] },
    { name: "cancel one", initial: 3, change: (visit, id) => cancelQty(visit, id, 1), amounts: [22000, 0, 22000] },
    { name: "cross threshold", initial: 2, change: visit => order(visit.sessionId, [sea(1)]), amounts: [23000, 1000, 22000] },
  ]) {
    const visit = await table();
    const original = await order(visit.sessionId, [{ menuId: stewId, qty: 2 }, ...(scenario.initial ? [sea(scenario.initial)] : [])]);
    const bill = await readBill(visit);
    const registration = couponRegistration();
    const [result] = await concurrently([
      act(visit, bill, registration, null, secondPos),
      scenario.change(visit, original.orderId),
    ]);
    assert.ok([200, 409].includes(result.response.status), JSON.stringify(result.data));
    if (result.response.status === 409) await act(visit, await readBill(visit), registration);
    const updated = await readBill(visit);
    assert.deepEqual([updated.gross, updated.total, updated.coupon.face, updated.coupon.applied,
      updated.coupon.unused, updated.remaining], [scenario.amounts[0], 22000, 30000, 22000, 8000, 0]);
    await act(visit, updated, registration, 409);
    const { data: done } = await act(visit, updated, complete);
    const sale = await verifySale(done.completedCheckoutIds[0], scenario.amounts, [["CUSTOMER_PAYMENT", 22000]]);
    assert.equal(sale.payments.length, 1);
    assert.equal(sale.payments[0].customerCouponForfeitedAmount, 8000);
    const entries = await query("SELECT description FROM audit_logs WHERE action_type='VISIT_COUPON_FINALIZED' AND entity_type='PAYMENT' AND entity_id=?",
      [sale.payments[0].paymentId]);
    assert.equal(entries.length, 1);
    assert.equal(JSON.parse(entries[0].description).forfeited, 8000);
    console.log(`PASS coupon/order race: ${scenario.name}`);
  }
  const couponRaceVisit = await table();
  await order(couponRaceVisit.sessionId, [{ menuId: stewId, qty: 2 }, sea(3)]);
  const couponRaceBill = await readBill(couponRaceVisit);
  const [registered, earlyComplete] = await concurrently([
    act(couponRaceVisit, couponRaceBill, couponRegistration()),
    act(couponRaceVisit, couponRaceBill, complete, 409, secondPos),
  ]);
  assert.ok(registered.data.success && !earlyComplete.data.success);
  const couponReady = await readBill(couponRaceVisit);
  const couponCompletions = await concurrently([pos, secondPos].map(cookie =>
    act(couponRaceVisit, couponReady, complete, null, cookie)));
  assert.deepEqual(couponCompletions.map(result => result.response.status).sort(), [200, 404]);
  await verifySale(couponCompletions.find(result => result.data.success).data.completedCheckoutIds[0],
    [23000, 1000, 22000], [["CUSTOMER_PAYMENT", 22000]]);
  console.log("PASS coupon/complete race and duplicate completion");

  const transferMethod = await first(`SELECT p.payment_method_id, p.method_name FROM payment_methods p JOIN payment_method_settings s USING (payment_method_id)
    WHERE p.method_code='TRANSFER' AND p.is_active=1 AND s.input_type='AMOUNT'
    AND (s.validity_enabled=0 OR CURRENT_DATE() BETWEEN s.valid_from AND s.valid_until)`);
  assert.ok(transferMethod, "An enabled TEST account-transfer method is required");
  const transfer = inputValue => ({ action: "PAY_OTHER", paymentMethodId: transferMethod.payment_method_id, inputValue });
  for (const [name, tenders] of [
    ["cash", [[cash(22000), "CASH", 22000]]],
    ["card", [[card(22000), "CARD", 22000]]],
    ["transfer", [[transfer(22000), "TRANSFER", 22000]]],
    ["cash/transfer", [[cash(5000), "CASH", 5000], [transfer(17000), "TRANSFER", 17000]]],
    ["card/transfer", [[card(10000), "CARD", 10000], [transfer(12000), "TRANSFER", 12000]]],
    ["cash/card/transfer", [[cash(5000), "CASH", 5000], [card(10000), "CARD", 10000], [transfer(7000), "TRANSFER", 7000]]],
  ]) {
    const visit = await table();
    await order(visit.sessionId, [{ menuId: stewId, qty: 2 }, sea(3)]);
    let bill = await readBill(visit);
    assert.deepEqual([bill.gross, bill.total, bill.remaining], [23000, 22000, 22000]);
    if (name === "card") {
      await act(visit, bill, card(22001), 409);
      assert.equal((await readBill(visit)).payments.length, 0);
    }
    let remaining = 22000;
    for (const [request, , applied] of tenders) {
      const { data } = await act(visit, bill, request);
      assert.deepEqual([data.tendered, data.applied], [applied, applied]);
      remaining -= applied;
      bill = await readBill(visit);
      assert.equal(bill.remaining, remaining);
    }
    if (name === "card") {
      const cardRow = await first("SELECT amount,approval_no,external_transaction_id,note FROM payments WHERE payment_id=?", [bill.payments[0].paymentId]);
      assert.deepEqual([Number(cardRow.amount), cardRow.approval_no, cardRow.external_transaction_id], [22000, null, null]);
      assert.match(cardRow.note, /DEV\/MOCK/);
      await act(visit, bill, card(22000), 409);
      const paymentId = bill.payments[0].paymentId;
      await act(visit, bill, { action: "CANCEL_PAYMENT", paymentId });
      assert.equal((await first("SELECT status FROM payments WHERE payment_id=?", [paymentId])).status, "CANCELLED");
      bill = await readBill(visit);
      assert.equal(bill.remaining, 22000);
      await act(visit, bill, card(22000));
      bill = await readBill(visit);
    }
    const { data: done } = await act(visit, bill, complete);
    const completedSale = await verifySale(done.completedCheckoutIds[0], [23000, 1000, 22000],
      tenders.map(([, method, amount]) => [method, amount]));
    if (name === "card") {
      assert.deepEqual(completedSale.payments.filter(row => row.status === "CANCELLED")
        .map(row => [row.methodCode, row.amount, row.appliedAmount]), [["CARD", 22000, 22000]]);
    }
    console.log(`PASS discounted checkout and receipt: ${name}`);
  }
  const transferVisit = await table();
  const transferOrder = await order(transferVisit.sessionId, [{ menuId: stewId, qty: 2 }, sea(2)]);
  await act(transferVisit, await readBill(transferVisit), transfer(5000));
  const added = await order(transferVisit.sessionId, [sea(1)]);
  let transferBill = await readBill(transferVisit);
  assert.deepEqual([transferBill.gross, transferBill.total, transferBill.paid, transferBill.remaining], [23000, 22000, 5000, 17000]);
  await cancelQty(transferVisit, transferOrder.orderId, 1);
  const cancelled = await readBill(transferVisit);
  assert.deepEqual([cancelled.gross, cancelled.total, cancelled.paid], [22000, 22000, 5000]);
  await act(transferVisit, cancelled, transfer(17000));
  transferBill = await readBill(transferVisit);
  await cancelQty(transferVisit, added.orderId, 1);
  await act(transferVisit, transferBill, complete, 409);
  const transferOverpay = await readBill(transferVisit);
  await act(transferVisit, transferOverpay, complete, 409);
  await act(transferVisit, transferOverpay, { action: "CANCEL_PAYMENT", paymentId: transferOverpay.payments[1].paymentId });
  await act(transferVisit, await readBill(transferVisit), transfer(16000));
  const transferDone = await act(transferVisit, await readBill(transferVisit), complete);
  await verifySale(transferDone.data.completedCheckoutIds[0], [21000, 0, 21000], [["TRANSFER", 5000], ["TRANSFER", 16000]]);
  console.log("PASS partial transfer, promotion threshold, cancellation, overpayment block and transfer recovery");

  const sameAmountVisit = await table();
  const beforeRemoval = await order(sameAmountVisit.sessionId, [sea(3)]);
  const sameAmountBill = await readBill(sameAmountVisit);
  const simultaneousPartial = await concurrently([pos, secondPos].map(cookie =>
    act(sameAmountVisit, sameAmountBill, cash(500), null, cookie)));
  assert.deepEqual(simultaneousPartial.map(result => result.response.status).sort(), [200, 409]);
  await act(sameAmountVisit, await readBill(sameAmountVisit), cash(1500));
  await cancelQty(sameAmountVisit, beforeRemoval.orderId, 1);
  const sameAmountDone = await act(sameAmountVisit, await readBill(sameAmountVisit), complete);
  await verifySale(sameAmountDone.data.completedCheckoutIds[0], [2000, 0, 2000], [["CASH", 500], ["CASH", 1500]]);
  console.log("PASS stale partial payment rejected and completion reprices gross/discount even when net amount is unchanged");

  const partyA = await table();
  const partyB = await table();
  const excludedPartyTable = await table();
  await order(partyA.sessionId, [sea(2)]);
  await order(partyB.sessionId, [sea(1)]);
  await order(excludedPartyTable.sessionId, [{ menuId: stewId, qty: 1 }]);
  let partyPath = await group([partyA, partyB, excludedPartyTable]);
  let partyState = await readBill(partyA);
  assert.deepEqual([partyState.gross, partyState.total, partyState.discounts], [13000, 13000, []]);
  const [readDuringRelease, releasedDuringRead] = await concurrently([readBill(partyA), releaseGroup(partyPath, null)]);
  assert.ok([2000, 13000].includes(readDuringRelease.total));
  assert.ok([200, 409].includes(releasedDuringRead.response.status), JSON.stringify(releasedDuringRead.data));
  if (releasedDuringRead.response.status === 409) await releaseGroup(partyPath);
  const beforeRemovalBill = partyState;
  partyPath = await group([partyA, partyB]);
  await act(partyA, beforeRemovalBill, cash(13000), 409);
  const excludedBill = await readBill(excludedPartyTable);
  assert.deepEqual([excludedBill.total, excludedBill.paid, excludedBill.sessionIds], [10000, 0, [excludedPartyTable.sessionId]]);
  partyState = await readBill(partyA);
  const [releaseRace, partialRace] = await concurrently([
    releaseGroup(partyPath, null),
    act(partyA, partyState, cash(500), null),
  ]);
  assert.deepEqual([releaseRace.response.status, partialRace.response.status].sort(), [200, 409]);
  if (releaseRace.data.success) {
    partyPath = await group([partyA, partyB]);
    await act(partyA, await readBill(partyA), cash(500));
  }
  await releaseGroup(partyPath, 409);
  partyState = await readBill(partyA);
  assert.deepEqual([partyState.total, partyState.paid, partyState.remaining], [3000, 500, 2500]);
  await act(partyA, partyState, { action: "CANCEL_PAYMENT", paymentId: partyState.payments[0].paymentId });
  await releaseGroup(partyPath);
  const individualBill = await readBill(partyB);
  assert.deepEqual([individualBill.total, individualBill.paid], [1000, 0]);
  const partyC = await table(false);
  partyPath = await group([partyA, partyB]);
  partyState = await readBill(partyB, secondPos);
  const [adding, paying] = await concurrently([
    call(`/api/table-sessions/${partyA.sessionId}/copy-orders`, { cookie: pos, body: { destinationTableIds: [partyC.id] }, status: null }),
    act(partyB, partyState, cash(3000), null, secondPos),
  ]);
  assert.ok([200, 409].includes(adding.response.status), JSON.stringify(adding.data));
  assert.ok([200, 409].includes(paying.response.status), JSON.stringify(paying.data));
  partyState = await readBill(partyA);
  assert.equal(partyState.total, adding.data.success ? 5000 : 3000);
  assert.equal(partyState.paid, paying.data.success ? 3000 : 0);
  if (partyState.remaining > 0) await act(partyA, partyState, cash(partyState.remaining));
  const [left, right] = await concurrently([readBill(partyA), readBill(partyB, secondPos)]);
  const groupFinishes = await concurrently([
    act(partyA, left, complete, null),
    act(partyB, right, complete, null, secondPos),
  ]);
  assert.equal(groupFinishes.filter(result => result.response.status === 200).length, 1);
  assert.ok(groupFinishes.every(result => [200, 404, 409].includes(result.response.status)));
  const partyDone = groupFinishes.find(result => result.data.success).data;
  assert.equal(partyDone.completedCheckoutIds.length, 1);
  const partyTotal = adding.data.success ? 5000 : 3000;
  await verifySale(partyDone.completedCheckoutIds[0], [partyTotal, 0, partyTotal], [["CASH", partyTotal]]);
  console.log("PASS party release/read, independent promotion quantities, partial-release recovery, adding a table and concurrent completion");

  if (process.argv.includes("--browser")) {
    const visit = await table();
    const companion = await table();
    await order(companion.sessionId, [sea(1)]);
    await withPromotionChrome({ base, cookie: pos }, async ({ navigate, wait, click, button, evaluate }) => {
      const posPath = `/tdkpos?refreshTables=1&selectedTableId=${visit.id}`;
      await navigate(posPath);
      await wait('!document.querySelector("[data-pos-promotion-detail]") && !document.querySelector("[data-pos-promotion-summary]")', "no promotion detail before a qualifying order");
      const addItem = async (name, quantity) => {
        const selector = `document.querySelector(${JSON.stringify(`button[aria-label="${name} 주문예정에 1개 추가"]`)})`;
        await wait(`document.readyState === "complete" && document.querySelector('.pos-category-button:not(:disabled)') && !!(${selector})`, `menu ${name}`);
        for (let i = 0; i < quantity; i++) await click(selector);
      };
      await addItem(`흑돼지김치찌개 ${tag}`, 2);
      await addItem(seaweed, 3);
      await wait(`!!(${button("주문")})`, "order button enabled");
      await click(button("주문"));
      await wait(`(() => {
        const detail = document.querySelector("[data-pos-promotion-detail]");
        return detail?.textContent.includes("2+1 행사 할인") && detail.parentElement?.querySelector("b.text-red-600")?.textContent.includes("1,000") && document.body.innerText.includes("22,000");
      })()`, "confirmed promotion name and unchanged amount in POS order summary");
      await navigate("/tdkpos/table-management");
      const shape = fixture => `document.querySelector(${JSON.stringify(`[data-table-management-item][aria-label="${fixture.tableNo}번 테이블"]`)})`;
      const defineGroup = button("일행 지정");
      await wait(`(() => {
        if (document.body.textContent.includes("일행으로 지정할 테이블을 선택해 주세요.")) return true;
        (${defineGroup})?.click(); return false;
      })()`, "enter party grouping mode");
      await click(shape(visit));
      await click(shape(companion));
      await click(defineGroup);
      await wait('document.body.textContent.includes("테이블을 일행으로 지정했습니다.")', "group created in POS");
      await navigate(posPath);
      await wait(`(() => {
        const party = [...document.querySelectorAll("section")].find(section => section.querySelector("h3")?.textContent.includes("일행 주문"));
        return party?.querySelector("[data-pos-promotion-detail]")?.textContent.includes("2+1 행사 할인");
      })()`, "promotion detail in the POS party-order summary");
      const { group_id: groupId } = await first("SELECT group_id FROM table_sessions WHERE session_id=?", [visit.sessionId]);
      assert.ok(groupId);
      partyGroupIds.push(groupId);
      assert.equal((await readBill(visit)).total, 23000);
      await navigate("/tdkpos/table-management");
      const removeGroup = button("일행 취소");
      await wait(`(() => {
        if (document.body.textContent.includes("취소할 일행을 선택해 주세요.")) return true;
        (${removeGroup})?.click(); return false;
      })()`, "enter party release mode");
      await wait(`!!(${shape(visit)})?.querySelector('[aria-label^="일행 그룹"]')`, "group membership is rendered");
      await click(shape(visit));
      await wait(`(${shape(visit)})?.classList.contains("z-10")`, "party selected for release");
      await click(removeGroup);
      await wait('document.body.textContent.includes("일행이 취소되었습니다.")', "party released in POS");
      assert.deepEqual([(await readBill(visit)).total, (await readBill(companion)).total], [22000, 1000]);
      await navigate(posPath);
      await wait('document.querySelector("[data-pos-promotion-detail]")?.textContent.includes("2+1 행사 할인")', "individual promotion detail restored");
      await evaluate(`(() => {
        const request = window.fetch.bind(window);
        window.stage04Payments = [];
        window.fetch = async (input, options) => {
          const path = new URL(input instanceof Request ? input.url : input, location.href).pathname;
          if (path === "/api/pos-settings/receipt-auto-print") return Response.json({success: true, enabled: false});
          if (path === "/api/pos-settings/payment-auto-complete") return Response.json({success: true, seconds: 0});
          if (path === "/cash-drawer/open") return Response.json({ok: true});
          const response = await request(input, options);
          if (path === "/api/checkouts" && options?.body) {
            const data = await response.clone().json();
            window.stage04Payments.push({ request: JSON.parse(options.body), data });
            if (data.accountTransferPaymentId) return Response.json({ ...data, accountTransferPaymentId: null }, { status: response.status });
          }
          return response;
        };
      })()`);
      const close = 'document.querySelector(\'button[aria-label="결제창 닫기"]\')';
      await wait(`(() => { if (${close}) return true; (${button("계산")})?.click(); return false; })()`, "open discounted checkout");
      await wait('document.body.textContent.includes("총 결제금액22,000원")', "22,000 checkout total");
      const keypad = async (digits, scope) => {
        for (const digit of digits) await click(button(digit, scope));
      };
      await keypad("5000");
      await click(button("현금"));
      await wait("window.stage04Payments[0]?.data.applied === 5000 && document.body.textContent.includes('남은금액17,000')", "cash partial payment");
      await keypad("10000");
      await click(button("카드"));
      await wait("window.stage04Payments[1]?.data.applied === 10000 && document.body.textContent.includes('남은금액7,000')", "development card");
      await click(button("기타"));
      const transferButton = button(transferMethod.method_name, `document.querySelector('[aria-label="고객결제 및 결제수단 목록"]')`);
      await wait(`!!(${transferButton})`, "configured transfer method");
      await click(transferButton);
      const other = 'document.querySelector(\'button[aria-label="기타결제 닫기"]\')?.closest("section")';
      await click(button("확인", other));
      await wait("window.stage04Payments[2]?.data.applied === 7000", "account transfer");
      const finish = button("결제완료");
      await wait(`!!(${finish})`, "finish composite payment");
      await click(finish);
      await wait("window.stage04Payments[3]?.data.success", "completed Chrome checkout");
      const records = await evaluate("window.stage04Payments");
      assert.deepEqual(records.slice(0, 3).map(record => record.request.amount ?? record.request.inputValue), [5000, 10000, 7000]);
      const checkoutId = records[3].data.completedCheckoutIds[0];
      await verifySale(checkoutId, [23000, 1000, 22000], [["CASH", 5000], ["CARD", 10000], ["TRANSFER", 7000]]);
      const { receipt_lookup_code: lookupCode } = await first("SELECT receipt_lookup_code FROM checkouts WHERE checkout_id=?", [checkoutId]);
      assert.ok(lookupCode);
      await navigate("/tdkpos/sales");
      const lookup = button("영수증조회 ⋮");
      const input = `document.querySelector('[aria-label="영수증 바코드 입력/스캔"]')`;
      await wait(`(() => { if (${input}) return true; (${lookup})?.click(); return false; })()`, "open receipt lookup");
      await evaluate(`(() => {
        const field = ${input};
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(field, ${JSON.stringify(lookupCode)});
        field.dispatchEvent(new Event("input", { bubbles: true }));
      })()`);
      const search = button("조회", `document.querySelector('[aria-labelledby="receipt-lookup-title"]')`);
      await wait(`!!(${search})`, "look up the completed receipt");
      await click(search);
      await wait(`[...document.querySelectorAll('[role="dialog"]')].some(dialog =>
        dialog.textContent.includes("(거래 #${checkoutId})") && dialog.textContent.includes("22,000") &&
        dialog.textContent.includes("할인금액-1,000"))`, "discounted sale detail");
    });
    console.log("PASS Chrome: POS order, party grouping/release, 22,000 checkout, cash/card/transfer, completion, receipt data and sales detail");
  }
  const { materializeKdsOrder } = await import("../src/lib/kds-server.ts");
  await db.beginTransaction();
  try {
    // The live KDS sync cursor and all other orders remain outside this fixture transaction.
    await query("UPDATE menus SET kds_kind='SOLO',kds_visible=1 WHERE menu_id=? AND menu_code=?", [menuId, tag + "A"]);
    const orderIds = [retries[0].orderId, decisions.find(result => result.success).acceptedOrderId, third.orderId];
    for (const orderId of orderIds) await materializeKdsOrder(db, orderId);
    const kdsRows = await query("SELECT order_id,member_items FROM kds_tasks WHERE order_id IN (?,?,?) ORDER BY order_id", orderIds);
    assert.equal(kdsRows.length, 3);
    const ids = kdsRows.map(row => JSON.parse(row.member_items)[0].itemId);
    const quantities = await query("SELECT qty,unit_price,item_type FROM order_items WHERE order_item_id IN (?,?,?) ORDER BY order_id", ids);
    assert.deepEqual(quantities.map(item => [item.qty, Number(item.unit_price), item.item_type]),
      [[1, 1000, "NORMAL"], [2, 1000, "NORMAL"], [3, 1000, "NORMAL"]]);
  } finally {
    await db.rollback();
  }
  console.log("PASS KDS materialization for isolated 1 + 2 + 3 orders");
  if (process.argv.includes("--browser")) {
    await withPromotionChrome({ base, cookie: pos }, async ({ navigate, wait }) => {
      await navigate(`/tdkpos?refreshTables=1&selectedTableId=${main.id}`);
      await wait(`(() => {
        const details = [...document.querySelectorAll("[data-pos-promotion-detail]")];
        return details.length === 1 && details[0].textContent.includes("2+1 행사 할인") &&
          !document.querySelector("[data-pos-promotion-summary]") && document.body.innerText.includes("- 2,000") &&
          document.body.innerText.includes("14,000");
      })()`, "POS promotion separated from receivable amount");
    });
    console.log("PASS Chrome: POS 2,000 promotion discount reflected in 14,000 receivable amount");

    const multiVisit = await table();
    await order(multiVisit.sessionId, [sea(3), extra(2)]);
    await withPromotionChrome({ base, cookie: pos }, async ({ navigate, wait }) => {
      await navigate(`/tdkpos?refreshTables=1&selectedTableId=${multiVisit.id}`);
      await wait(`(() => {
        const details = [...document.querySelectorAll("[data-pos-promotion-detail]")];
        const labels = details.map(detail => detail.textContent);
        return labels.length === 2 && labels.some(label => label.includes(${JSON.stringify(`${tag} 2+1 행사 할인`)})) &&
          labels.some(label => label.includes(${JSON.stringify(`${tag} 1+1 행사 할인`)})) &&
          document.body.innerText.includes("- 2,000") && document.body.innerText.includes("3,000") &&
          !document.querySelector("[data-pos-promotion-summary]");
      })()`, "multiple confirmed promotion names and combined POS amount");
    });
    console.log("PASS Chrome: two applied promotions appear as separate details under the combined discount");
  }
  const mixed = await table();
  await qrCustomer(mixed);
  const p1 = await pending(mixed, menuId, seaweed, 1);
  const p2 = await pending(mixed, menuId, seaweed, 1);
  await concurrently([order(mixed.sessionId, [sea(1)]), approve(p1), approve(p2)]);
  assert.deepEqual((await events(mixed.sessionId)).map(event => Number(event.discount_delta)), [0, 0, 1000]);
  const posRace = await table();
  await concurrently([order(posRace.sessionId, [sea(1)]), order(posRace.sessionId, [sea(2)])]);
  assert.equal((await summary(posRace.sessionId)).discount, 1000);
  await order(posRace.sessionId, [sea(100, true)]);
  assert.equal((await events(posRace.sessionId)).length, 2);
  const manual = await call(`/api/table-sessions/${posRace.sessionId}/discounts`, {
    cookie: pos, body: { discounts: [{ type: "AMOUNT", amount: 200 }] },
  });
  assert.equal(Number(manual.data.discounts[0].discountAmount), 200);
  assert.equal((await summary(posRace.sessionId)).discount, 1000);
  const [paidItem] = await query(`SELECT oi.order_item_id FROM order_items oi JOIN orders o USING (order_id)
    WHERE o.session_id=? AND oi.item_type='NORMAL' AND oi.qty=2`, [posRace.sessionId]);
  await call("/api/order-items/cancellations/batch", { cookie: pos, body: { currentSessionId: posRace.sessionId,
    reason: "고객 요청", cancellations: [{ orderItemId: paidItem.order_item_id, qty: 1 }] } });
  const adjusted = await summary(posRace.sessionId);
  assert.deepEqual([adjusted.gross, adjusted.discount, adjusted.adjustmentDelta, adjusted.expectedAmount], [2000, 0, -1000, 2000]);
  await order(posRace.sessionId, [sea(1)]);
  const reconciled = JSON.parse((await events(posRace.sessionId)).at(-1).price_snapshot);
  assert.deepEqual([reconciled.additionalDiscount, reconciled.adjustmentDelta], [1000, -1000]);
  await concurrently([
    order(posRace.sessionId, [sea(1)]),
    call("/api/order-items/cancellations/batch", { cookie: pos, body: { currentSessionId: posRace.sessionId,
      reason: "고객 요청", cancellations: [{ orderItemId: paidItem.order_item_id, qty: 1 }] } }),
  ]);
  assert.deepEqual((await summary(posRace.sessionId)).rules.map(item => [item.quantity, item.discount]), [[3, 1000]]);
  for (const [quantity, discount] of [[1, 0], [2, 0], [3, 1000], [6, 2000]]) {
    const fresh = await table();
    await order(fresh.sessionId, [sea(quantity)]);
    assert.equal((await summary(fresh.sessionId)).discount, discount);
  }

  await revise({ ...config, buyQuantity: 3 });
  await order(main.sessionId, [sea(3)]);
  let versions = (await summary(main.sessionId)).rules;
  assert.deepEqual(versions.map(row => [row.revision, row.quantity, row.discount]), [[1, 6, 2000], [2, 3, 0]]);
  await revise({ enabled: false });
  await order(main.sessionId, [sea(4)]);
  assert.equal((await events(main.sessionId)).length, 4);
  await revise({ enabled: true });
  await order(main.sessionId, [sea(4)]);
  await query("UPDATE menus SET price=1200 WHERE menu_id=? AND menu_code=?", [menuId, tag + "A"]);
  await order(main.sessionId, [sea(4)]);
  versions = (await summary(main.sessionId)).rules;
  assert.deepEqual(versions.slice(-2).map(row => [row.revision, row.unitPrice, row.discount]), [[4, 1000, 1000], [4, 1200, 1200]]);
  assert.deepEqual((await events(main.sessionId)).slice(0, 3), ledger);
  await revise({ ...config, startsAt: "2020-01-01T00:00:00+09:00", endsAt: "2020-02-01T00:00:00+09:00" });
  await order(main.sessionId, [sea(6)]);
  assert.equal((await events(main.sessionId)).length, 6);
  await revise(config);
  const toggleRace = await table();
  const activeRevision = rule.revision;
  await concurrently([order(toggleRace.sessionId, [sea(3)]), revise({ enabled: false })]);
  const toggleEvents = await events(toggleRace.sessionId);
  assert.ok(toggleEvents.length <= 1);
  if (toggleEvents.length) {
    assert.equal(JSON.parse(toggleEvents[0].rule_snapshot).revision, activeRevision);
    assert.equal(Number(toggleEvents[0].discount_delta), 1200);
  }
  await revise({ enabled: true });

  const settlementRace = await table();
  const raceOrder = await order(settlementRace.sessionId, [sea(3)]);
  const raceCheckoutPath = `/api/checkouts?tableId=${settlementRace.id}&expectedSessionId=${settlementRace.sessionId}`;
  const raceBill = (await call(raceCheckoutPath, { cookie: pos })).data;
  const [raceItem] = await query("SELECT order_item_id FROM order_items WHERE order_id=? AND menu_id=?", [raceOrder.orderId, menuId]);
  const raceResults = await Promise.all([
    call("/api/checkouts", { cookie: pos, body: { tableId: settlementRace.id,
      expectedSessionId: settlementRace.sessionId, action: "PAY", methodCode: "CASH", amount: 1000,
      expectedBillVersion: raceBill.billVersion }, status: null }),
    call(sessionPath(settlementRace.sessionId), { cookie: pos, body: { items: [sea(1)] }, status: null }),
    call("/api/order-items/cancellations/batch", { cookie: pos, body: { currentSessionId: settlementRace.sessionId,
      reason: "기타", detail: "stage 4 concurrency", cancellations: [{ orderItemId: raceItem.order_item_id, qty: 1 }] }, status: null }),
  ]);
  assert.ok([200, 409].includes(raceResults[0].response.status), JSON.stringify(raceResults[0].data));
  assert.equal(raceResults[1].response.status, 200, JSON.stringify(raceResults[1].data));
  assert.equal(raceResults[2].response.status, 200, JSON.stringify(raceResults[2].data));
  let reconciledBill = (await call(raceCheckoutPath, { cookie: pos })).data;
  assert.deepEqual([reconciledBill.gross, reconciledBill.discounts.reduce((sum, row) => sum + row.amount, 0),
    reconciledBill.total], [3600, 1200, 2400]);
  if (!raceResults[0].data.success) {
    const retry = await call("/api/checkouts", { cookie: pos, body: { tableId: settlementRace.id,
      expectedSessionId: settlementRace.sessionId, action: "PAY", methodCode: "CASH", amount: 1000,
      expectedBillVersion: reconciledBill.billVersion } });
    assert.equal(retry.data.success, true, JSON.stringify(retry.data));
    reconciledBill = (await call(raceCheckoutPath, { cookie: pos })).data;
  }
  assert.deepEqual([reconciledBill.paid, reconciledBill.remaining], [1000, 1400]);
  const raceFinalPayment = await call("/api/checkouts", { cookie: pos, body: { tableId: settlementRace.id,
    expectedSessionId: settlementRace.sessionId, action: "PAY", methodCode: "CARD", amount: 1400,
    expectedBillVersion: reconciledBill.billVersion } });
  assert.equal(raceFinalPayment.data.success, true, JSON.stringify(raceFinalPayment.data));
  const [raceCheckout] = await query(`SELECT DISTINCT c.checkout_id FROM checkouts c
    JOIN checkout_items ci USING (checkout_id) JOIN order_items oi USING (order_item_id)
    JOIN orders o USING (order_id) WHERE o.session_id=?`, [settlementRace.sessionId]);
  const raceSale = (await call(`/api/sales?checkoutId=${raceCheckout.checkout_id}`, { cookie: pos })).data.sale;
  assert.deepEqual([raceSale.subtotalAmount, raceSale.discountAmount, raceSale.totalAmount, raceSale.approvedAmount], [3600, 1200, 2400, 2400]);
  assert.equal(raceSale.items.reduce((sum, item) => sum + item.qty, 0), 3);
  console.log("PASS stage 4 concurrency: payment, order addition and cancellation serialized; stale payment rejected or reconciled to the same 3,600 - 1,200 = 2,400 sale");

  const duplicatePayVisit = await table();
  await order(duplicatePayVisit.sessionId, [sea(3)]);
  const duplicatePayPath = `/api/checkouts?tableId=${duplicatePayVisit.id}&expectedSessionId=${duplicatePayVisit.sessionId}`;
  const duplicatePayBill = (await call(duplicatePayPath, { cookie: pos })).data;
  const duplicatePayments = await Promise.all([
    call("/api/checkouts", { cookie: pos, body: { tableId: duplicatePayVisit.id,
      expectedSessionId: duplicatePayVisit.sessionId, action: "PAY", methodCode: "CASH", amount: 2400,
      expectedBillVersion: duplicatePayBill.billVersion }, status: null }),
    call("/api/checkouts", { cookie: pos, body: { tableId: duplicatePayVisit.id,
      expectedSessionId: duplicatePayVisit.sessionId, action: "PAY", methodCode: "CASH", amount: 2400,
      expectedBillVersion: duplicatePayBill.billVersion }, status: null }),
  ]);
  assert.deepEqual(duplicatePayments.map(result => result.response.status).sort(), [200, 409]);
  const duplicatePayState = (await call(duplicatePayPath, { cookie: pos })).data;
  assert.deepEqual([duplicatePayState.total, duplicatePayState.paid, duplicatePayState.remaining], [2400, 2400, 0]);
  assert.equal(Number((await query("SELECT COUNT(*) AS count FROM payments p JOIN checkout_items ci USING (checkout_id) JOIN order_items oi USING (order_item_id) JOIN orders o USING (order_id) WHERE o.session_id=? AND p.status='APPROVED'", [duplicatePayVisit.sessionId]))[0].count), 1);
  console.log("PASS stage 4 duplicate payment: two concurrent full-payment requests produced one approved payment and one 409 rejection");

  const overpayVisit = await table();
  const overpayOrder = await order(overpayVisit.sessionId, [sea(4)]);
  const overpayPath = `/api/checkouts?tableId=${overpayVisit.id}&expectedSessionId=${overpayVisit.sessionId}`;
  const beforeOverpay = (await call(overpayPath, { cookie: pos })).data;
  assert.deepEqual([beforeOverpay.gross, beforeOverpay.total], [4800, 3600]);
  const fullPayment = await call("/api/checkouts", { cookie: pos, body: { tableId: overpayVisit.id,
    expectedSessionId: overpayVisit.sessionId, action: "PAY", methodCode: "CASH", amount: 3600,
    expectedBillVersion: beforeOverpay.billVersion } });
  assert.equal(fullPayment.data.success, true, JSON.stringify(fullPayment.data));
  const [overpayItem] = await query("SELECT order_item_id FROM order_items WHERE order_id=? AND menu_id=?", [overpayOrder.orderId, menuId]);
  const postPaymentCancellation = await call("/api/order-items/cancellations/batch", { cookie: pos, body: {
    currentSessionId: overpayVisit.sessionId, reason: "기타", detail: "stage 4 post-payment repricing",
    cancellations: [{ orderItemId: overpayItem.order_item_id, qty: 2 }],
  } });
  assert.equal(postPaymentCancellation.data.success, true, JSON.stringify(postPaymentCancellation.data));
  const changedAfterPayment = (await call(overpayPath, { cookie: pos })).data;
  assert.deepEqual([changedAfterPayment.gross, changedAfterPayment.total, changedAfterPayment.paid,
    changedAfterPayment.remaining], [2400, 2400, 3600, 0]);
  const blockedCompletion = await call("/api/checkouts", { cookie: pos, body: { tableId: overpayVisit.id,
    expectedSessionId: overpayVisit.sessionId, action: "COMPLETE", expectedBillVersion: changedAfterPayment.billVersion,
  }, status: null });
  assert.equal(blockedCompletion.response.status, 409, JSON.stringify(blockedCompletion.data));
  assert.match(blockedCompletion.data.message, /초과/);
  const preservedPayment = await first("SELECT status,amount FROM payments WHERE checkout_id=? ORDER BY payment_id DESC LIMIT 1",
    [changedAfterPayment.checkoutId]);
  assert.deepEqual([preservedPayment.status, Number(preservedPayment.amount)], ["APPROVED", 3600]);
  console.log("PASS stage 4 post-payment cancellation: 1,200 overpayment is surfaced and completion blocked; approved payment history remains intact");

  const rollback = await table();
  await qrCustomer(rollback);
  const failing = await pending(rollback, menuId, seaweed, 3, 1200);
  await query("UPDATE promotions SET buy_quantity=0 WHERE promotion_id=? AND menu_id=?", [rule.id, menuId]);
  await approve(failing, 503);
  assert.equal((await first("SELECT status FROM qr_orders WHERE qr_order_id=?", [failing])).status, "PENDING");
  assert.equal((await first("SELECT COUNT(*) AS n FROM orders WHERE session_id=?", [rollback.sessionId])).n, 0);
  assert.equal((await events(rollback.sessionId)).length, 0);
  await query("UPDATE promotions SET buy_quantity=2 WHERE promotion_id=? AND menu_id=?", [rule.id, menuId]);
  await approve(failing);
  assert.equal((await summary(rollback.sessionId)).discount, 1200);
  const oldSession = rollback.sessionId;
  // Close only this synthetic visit; payment and completion routes are outside the promotion integration.
  await query("UPDATE table_sessions SET status='CLOSED',closed_at=NOW() WHERE session_id=? AND table_id=?", [oldSession, rollback.id]);
  const newSession = (await call("/api/table-sessions", { cookie: pos, body: { tableId: rollback.id, personCount: 1, babyCount: 0 }, status: null })).data.sessionId;
  assert.ok(newSession && newSession !== oldSession);
  await order(newSession, [sea(1)]);
  assert.deepEqual((await summary(newSession)).rules.map(entry => [entry.quantity, entry.discount]), [[1, 0]]);
  console.log("PASS stage 3 HTTP/DB: POS and HOS, same-visit quantity, request retry, promotion versions, pricing, cancellation, atomic rollback, isolated new visit");
} finally {
  try {
    await db.beginTransaction();
    for (const table of tables) {
      const relatedCheckouts = await query(`SELECT DISTINCT c.checkout_id FROM checkouts c
        JOIN checkout_items ci USING (checkout_id) JOIN order_items oi USING (order_item_id)
        JOIN orders o USING (order_id) WHERE o.session_id IN
          (SELECT session_id FROM table_sessions WHERE table_id=?)
        UNION SELECT p.checkout_id FROM payments p JOIN payment_session_allocations a USING (payment_id)
        JOIN table_sessions s USING (session_id) WHERE s.table_id=?`, [table.id, table.id]);
      for (const row of relatedCheckouts) {
        await query("DELETE FROM audit_logs WHERE action_type='VISIT_COUPON_FINALIZED' AND entity_type='PAYMENT' AND entity_id IN (SELECT payment_id FROM payments WHERE checkout_id=?)", [row.checkout_id]);
        await query("DELETE FROM customer_prepaid_ledger WHERE payment_id IN (SELECT payment_id FROM payments WHERE checkout_id=?)", [row.checkout_id]);
        await query("DELETE FROM payment_other_details WHERE payment_id IN (SELECT payment_id FROM payments WHERE checkout_id=?)", [row.checkout_id]);
        await query("DELETE FROM payment_session_allocations WHERE payment_id IN (SELECT payment_id FROM payments WHERE checkout_id=?)", [row.checkout_id]);
        await query("DELETE FROM payments WHERE checkout_id=?", [row.checkout_id]);
        await query("DELETE FROM checkout_items WHERE checkout_id=?", [row.checkout_id]);
        await query("DELETE FROM checkouts WHERE checkout_id=?", [row.checkout_id]);
      }
      await query("DELETE FROM qr_table_order_claims WHERE table_id=?", [table.id]);
      await query("DELETE FROM qr_order_auth_attempts WHERE table_id=?", [table.id]);
      await query("DELETE i FROM qr_order_items i JOIN qr_orders q USING (qr_order_id) JOIN qr_sessions s USING (qr_session_id) WHERE s.table_id=?", [table.id]);
      await query("DELETE q FROM qr_orders q JOIN qr_sessions s USING (qr_session_id) WHERE s.table_id=?", [table.id]);
      await query("DELETE FROM qr_sessions WHERE table_id=?", [table.id]);
      await query("DELETE e FROM promotion_events e JOIN table_sessions s USING (session_id) WHERE s.table_id=?", [table.id]);
      await query("DELETE c FROM order_item_cancellations c JOIN order_items i USING (order_item_id) JOIN orders o USING (order_id) JOIN table_sessions s USING (session_id) WHERE s.table_id=?", [table.id]);
      await query("DELETE i FROM order_items i JOIN orders o USING (order_id) JOIN table_sessions s USING (session_id) WHERE s.table_id=?", [table.id]);
      await query("DELETE o FROM orders o JOIN table_sessions s USING (session_id) WHERE s.table_id=?", [table.id]);
      await query("DELETE d FROM table_session_discounts d JOIN table_sessions s USING (session_id) WHERE s.table_id=?", [table.id]);
      if (table.qrCode) {
        await query("DELETE FROM qr_table_links WHERE qr_code_id=? AND table_id=?", [table.qrCode, table.id]);
        await query("DELETE FROM qr_codes WHERE qr_code_id=?", [table.qrCode]);
      }
      await query("DELETE FROM table_sessions WHERE table_id=?", [table.id]);
      await query("DELETE FROM dining_tables WHERE table_id=? AND table_no=?", [table.id, table.tableNo]);
    }
    for (const id of partyGroupIds) await query("DELETE FROM party_groups WHERE group_id=? AND created_by_staff_id=?", [id, staffId]);
    for (const id of menus) {
      await query("DELETE v FROM promotion_versions v JOIN promotions p USING (promotion_id) WHERE p.menu_id=?", [id]);
      await query("DELETE FROM promotions WHERE menu_id=?", [id]);
      await query("DELETE FROM menus WHERE menu_id=? AND LEFT(menu_code,?)=?", [id, tag.length, tag]);
    }
    for (const id of customers) await query("DELETE FROM customers WHERE customer_id=?", [id]);
    for (const id of staffSessions) await query("DELETE FROM staff_sessions WHERE staff_session_id=?", [id]);
    for (const id of trustIds) await query("DELETE FROM program_trust_tokens WHERE token_id=?", [id]);
    if (openingFundId !== null) {
      const removed = await query(`DELETE FROM cash_opening_funds WHERE cash_opening_fund_id=? AND business_date=?
        AND total_amount=0 AND other_amount=0 AND count_50000=0 AND count_10000=0 AND count_5000=0
        AND count_1000=0 AND count_500=0 AND count_100=0`, [openingFundId, openingBusinessDate]);
      assert.equal(removed.affectedRows, 1, "Temporary opening fund changed outside the test fixture; preserve it for review");
    }
    if (staffId) await query("DELETE FROM staff WHERE staff_id=? AND staff_code=?", [staffId, tag]);
    await db.commit();
    console.log("PASS cleanup: synthetic test data removed");
  } catch (error) {
    await db.rollback();
    throw error;
  } finally {
    await db.end();
  }
}
