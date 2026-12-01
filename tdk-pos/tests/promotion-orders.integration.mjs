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

assert.equal((await call("/api/db-test")).data.result[0].database_name, "TDK_POS_TEST");
const db = await mysql.createConnection({
  host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST",
});
const query = async (sql, args = []) => (await db.execute(sql, args))[0];
const first = async (sql, args = []) => (await query(sql, args))[0];
const inserted = async (sql, args = []) => Number((await query(sql, args)).insertId);
const tables = [];
const menus = [];
const staffSessions = [];
const trustIds = [];
let staffId;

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

async function table() {
  const tableNo = tag + tables.length;
  const id = await inserted("INSERT INTO dining_tables (table_no,capacity,is_active) VALUES (?,8,1)", [tableNo]);
  const value = { id, tableNo };
  tables.push(value);
  value.sessionId = await inserted("INSERT INTO table_sessions (table_id,status,session_kind,opened_by_staff_id) VALUES (?,'OPEN','DINE_IN',?)",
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
  assert.equal((await first("SELECT DATABASE() AS name")).name, "TDK_POS_TEST");
  const salt = randomBytes(16).toString("hex");
  const pinHash = `scrypt$16384$8$1$${salt}$${scryptSync("019374", salt, 64).toString("hex")}`;
  staffId = await inserted(`INSERT INTO staff (staff_code,name,employee_pin_hash,role,is_active,pos_enabled,hos_enabled,admin_enabled)
    VALUES (?,?,?,'MANAGER',1,1,1,1)`, [tag, tag, pinHash]);
  const pos = await credential("POS", "POS");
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
  const approve = async (id, status = 200) => (await call(api, {
    cookie: hos, method: "PATCH", body: { qrOrderId: id, action: "ACCEPT" }, status,
  })).data;
  const summary = async id => (await call(sessionPath(id), { cookie: pos })).data.promotion;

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
  if (qrStatus.availability.allowed) {
    assert.equal(qrStatus.representativeState, "OWN_CONFIRMED");
    const send = { requestId: randomUUID(), cart: [{ menuId, qty: 1, options: [] }] };
    const submitted = await call("/api/qr/table-orders", { cookie: customer, body: send, status: 201 });
    const repeat = await call("/api/qr/table-orders", { cookie: customer, body: send });
    assert.equal(repeat.data.qrOrderId, submitted.data.qrOrderId);
    assert.equal(repeat.data.duplicate, true);
    await call(api, { cookie: hos, method: "PATCH", body: { qrOrderId: submitted.data.qrOrderId, action: "REJECT" } });
    console.log("PASS QR submission and request retry through customer API");
  } else {
    console.log("SKIP customer submission: development ordering is closed by its existing settings");
  }
  const third = await order(main.sessionId, [sea(3)]);
  const snapshot = await summary(main.sessionId);
  assert.deepEqual([snapshot.gross, snapshot.discount, snapshot.expectedAmount], [16000, 2000, 14000]);
  const ledger = await events(main.sessionId);
  assert.deepEqual(ledger.map(event => Number(event.discount_delta)), [0, 1000, 1000]);
  assert.deepEqual(ledger.map(event => JSON.parse(event.price_snapshot).quantity), [1, 3, 6]);
  assert.equal(JSON.parse(ledger[2].price_snapshot).orderItemIds.length, 1);
  const bill = await first("SELECT SUM(total_amount) AS total,SUM(discount_amount) AS discount FROM orders WHERE session_id=?", [main.sessionId]);
  assert.deepEqual([Number(bill.total), Number(bill.discount)], [16000, 0]);
  assert.equal((await first(`SELECT COUNT(*) AS n FROM checkout_items ci JOIN order_items oi USING (order_item_id)
    JOIN orders o USING (order_id) WHERE o.session_id=?`, [main.sessionId])).n, 0);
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
        const panel = document.querySelector("[data-pos-promotion-summary]");
        return panel && panel.textContent.includes("할인 미반영 — 결제 연동 전") &&
          panel.textContent.includes("예상 행사 할인 -2,000") &&
          panel.textContent.includes("행사 적용 예상액 14,000") &&
          panel.nextElementSibling?.textContent.includes("받을금액16,000");
      })()`, "POS promotion separated from receivable amount");
    });
    console.log("PASS Chrome: POS 2,000 discount estimate and 16,000 receivable amount");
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
    for (const id of menus) {
      await query("DELETE v FROM promotion_versions v JOIN promotions p USING (promotion_id) WHERE p.menu_id=?", [id]);
      await query("DELETE FROM promotions WHERE menu_id=?", [id]);
      await query("DELETE FROM menus WHERE menu_id=? AND LEFT(menu_code,?)=?", [id, tag.length, tag]);
    }
    for (const id of staffSessions) await query("DELETE FROM staff_sessions WHERE staff_session_id=?", [id]);
    for (const id of trustIds) await query("DELETE FROM program_trust_tokens WHERE token_id=?", [id]);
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
