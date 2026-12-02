import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import mysql from "mysql2/promise";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
assert.equal(process.env.DB_HOST, "127.0.0.1");
const base = new URL(process.env.TDK_COUPON_TEST_URL);
assert.equal(base.origin, `http://127.0.0.1:${base.port}`);
assert.equal(base.href, base.origin + "/");
const db = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST" });
const run = async (sql, values = []) => (await db.execute(sql, values))[0];
const insert = async (sql, values) => Number((await run(sql, values)).insertId);
const hash = value => createHash("sha256").update(value).digest("hex");
const tag = "ZZCOL" + randomBytes(4).toString("hex");
const fixtures = { tables: [], visits: [], menus: [], customers: [], staffSessions: [], trust: [] };
const create = async (kind, sql, values) => {
  const id = await insert(sql, values);
  fixtures[kind].push(id);
  return id;
};
let staffId, groupId, cookie;
const api = async (path, { method, body, allowStatus, credential = cookie } = {}) => {
  const response = await fetch(new URL(path, base), { method: method ?? (body ? "POST" : "GET"), cache: "no-store",
    signal: AbortSignal.timeout(30_000),
    headers: { ...(credential && { cookie: credential }), ...(method || body ? { origin: base.origin } : {}),
      ...(body && { "Content-Type": "application/json" }) }, body: body && JSON.stringify(body) });
  const data = await response.json();
  if (!allowStatus) assert.equal(response.status, 200, `${path}: ${JSON.stringify(data)}`);
  return { status: response.status, data };
};
const login = async () => {
  const trust = randomBytes(32).toString("base64url");
  const token = randomBytes(32).toString("base64url");
  const trustId = await create("trust", "INSERT INTO program_trust_tokens (program,token_hash,enrolled_by_staff_id) VALUES ('POS',?,?)", [hash(trust), staffId]);
  await create("staffSessions", "INSERT INTO staff_sessions (staff_id,trust_token_id,session_token_hash,session_type,status) VALUES (?,?,?,'POS','ACTIVE')",
    [staffId, trustId, hash(token)]);
  return `tdk_pos_session=${token}; tdk_pos_trust_${trustId}=${trust}`;
};
const checkoutPath = visit => `/api/checkouts?tableId=${visit.tableId}&expectedSessionId=${visit.sessionId}`;

try {
  assert.equal((await api("/api/db-test")).data.result[0].database_name.toUpperCase(), "TDK_POS_TEST");
  const [dbInfo] = await run("SELECT DATABASE() AS name,LOWER(@@datadir) AS dataDir");
  assert.equal(dbInfo.name.toUpperCase(), "TDK_POS_TEST");
  assert.match(dbInfo.dataDir, /tdkon-checkout-legacy-/);
  const missing = await run(`SELECT COLUMN_NAME FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='party_groups' AND COLUMN_NAME='party_customer_id'`);
  assert.equal(missing.length, 0, "The isolated schema must precede the party customer migration");
  assert.equal((await run("SELECT table_id FROM dining_tables WHERE table_no IN ('9','10')")).length, 0);
  staffId = await insert(`INSERT INTO staff (staff_code,name,admin_login_id,employee_pin_hash,role,is_active,pos_enabled)
    VALUES (?,?,?,'fixture-pin-is-not-used','MANAGER',1,1)`, [tag, tag, tag.toLowerCase()]);
  cookie = await login();
  const otherPos = await login();
  const commonName = "숨비페이스";
  const common = await create("customers", "INSERT INTO customers (name) VALUES (?)", [commonName]);
  const different = await create("customers", "INSERT INTO customers (name) VALUES (?)", [`different ${tag}`]);
  const [{ categoryId }] = await run("SELECT category_id AS categoryId FROM menu_categories WHERE is_active=1 ORDER BY category_id LIMIT 1");
  const makeVisit = async (number, price) => {
    const tableId = await create("tables", "INSERT INTO dining_tables (table_no,capacity,is_active) VALUES (?,4,1)", [number]);
    const { data: opened } = await api("/api/table-sessions", { body: { tableId, personCount: 2 } });
    const sessionId = opened.sessionId;
    fixtures.visits.push(sessionId);
    const menuId = await create("menus", "INSERT INTO menus (menu_code,pos_name,category_id,price,is_active,kds_visible) VALUES (?,?,?,?,1,0)",
      [tag + number, `정산 시험 ${tag}`, categoryId, price]);
    await api(`/api/table-sessions/${sessionId}/orders`, { body: { requestId: randomUUID(), items: [{ menuId, qty: 1 }] } });
    return { tableId, sessionId, menuId };
  };
  const nine = await makeVisit("9", 27000);
  const ten = await makeVisit("10", 16000);
  const assign = (visit, customerId) => run("UPDATE table_sessions SET pickup_customer_id=? WHERE session_id=?", [customerId, visit.sessionId]);
  await assign(nine, common);
  assert.equal((await api(checkoutPath(nine))).data.displayCustomerName, commonName);
  assert.equal((await api(checkoutPath(nine))).data.total, 27000);
  assert.equal((await api(checkoutPath(ten))).data.displayCustomerName, null);
  assert.equal((await api(checkoutPath(ten))).data.total, 16000);
  await assign(ten, common);

  if (process.argv.includes("--reproduce")) {
    groupId = await insert("INSERT INTO party_groups (status,created_by_staff_id) VALUES ('ACTIVE',?)", [staffId]);
    await run("UPDATE table_sessions SET group_id=? WHERE session_id IN (?,?)", [groupId, nine.sessionId, ten.sessionId]);
    const failed = await api(checkoutPath(nine), { allowStatus: true });
    assert.deepEqual(failed, { status: 500, data: { success: false, message: "결제 정보를 불러올 수 없습니다." } });
    await assert.rejects(run(`SELECT g.group_id,g.party_customer_id,c.name FROM party_groups g
      LEFT JOIN customers c ON c.customer_id=g.party_customer_id WHERE g.group_id=? AND g.status='ACTIVE'`, [groupId]),
    error => error.code === "ER_BAD_FIELD_ERROR" && error.errno === 1054 && error.message.includes("party_customer_id"));
    console.log("REPRODUCED legacy 9·10 checkout: HTTP 500 / ER_BAD_FIELD_ERROR (1054, party_groups.party_customer_id)");
  } else {
    const created = await api("/api/table-sessions/party-groups", { body: { tableIds: [nine.tableId, ten.tableId] } });
    groupId = created.data.groupId;
    assert.equal((await api(checkoutPath(nine), { allowStatus: true, credential: null })).status, 401);
    const groupPath = `/api/table-sessions/party-groups/${groupId}`;
    assert.equal((await api(groupPath, { allowStatus: true })).status, 503);
    assert.equal((await api(groupPath, { method: "PATCH", allowStatus: true,
      body: { sessionIds: [nine.sessionId, ten.sessionId], expectedCustomerId: null, customerId: common } })).status, 503);
    const verify = async (name, remaining = 43000) => {
      const [{ data: first }, { data: second }] = await Promise.all([
        api(checkoutPath(nine)), api(checkoutPath(ten), { credential: otherPos }),
      ]);
      for (const state of [first, second]) {
        assert.equal(state.success, true);
        assert.equal(state.isPartyBill, true);
        assert.deepEqual(state.tableNos, ["9", "10"]);
        assert.deepEqual(new Set(state.sessionIds), new Set([nine.sessionId, ten.sessionId]));
        assert.equal(state.total, 43000);
        assert.equal(state.remaining, remaining);
        assert.equal(state.displayCustomerName, name);
        assert.equal(state.party, null);
      }
      return first;
    };
    await verify(commonName);
    await assign(ten, different);
    await verify(null);
    await assign(ten, null);
    await verify(null);
    await assign(nine, null);
    await verify(null);
    await assign(nine, common);
    await assign(ten, common);
    const state = await verify(commonName);
    const payment = await api("/api/checkouts", { body: { tableId: nine.tableId, expectedSessionId: nine.sessionId,
      action: "PAY", methodCode: "CASH", amount: 3000, expectedBillVersion: state.billVersion } });
    assert.equal(payment.data.state.remaining, 40000);
    const paid = await verify(commonName, 40000);
    assert.equal(paid.paid, 3000);
    assert.equal(paid.payments.length, 1);

    if (process.argv.includes("--browser")) {
      await withPromotionChrome({ base, cookie }, async ({ navigate, wait, click, button, evaluate }) => {
        await navigate(`/tdkpos?refreshTables=1&selectedTableId=${nine.tableId}`);
        await wait(`!!(${button("계산")})`, "group calculation button");
        await click(button("계산"));
        const dialog = `document.querySelector('[role="dialog"][aria-modal="true"]')`;
        await wait(`${dialog}?.innerText.includes("43,000") && ${dialog}?.innerText.includes("40,000") && ${dialog}?.innerText.includes("${commonName}")`, "legacy group payment view");
        await evaluate(`(() => {
          const original = window.fetch.bind(window);
          window.checkoutLookupFailure = true;
          window.fetch = (url, init) => window.checkoutLookupFailure && String(url).startsWith("/api/checkouts?") ?
            Promise.resolve(new Response(JSON.stringify({success:false, code:"CHECKOUT_STATE_UNAVAILABLE",message:"결제 정보를 불러올 수 없습니다."}),
              {status:500,headers:{"content-type":"application/json"}})) : original(url, init);
        })()`);
        await wait(`${dialog}?.innerText.includes("결제 정보를 불러올 수 없습니다.") && !${dialog}?.querySelector('[aria-label="결제수단 선택"]')`, "financial lookup failure removes actionable payment controls");
        await evaluate("window.checkoutLookupFailure = false");
        await wait(`${dialog}?.innerText.includes("40,000") && !!${dialog}?.querySelector('[aria-label="결제수단 선택"]')`, "poll recovers verified payment state");
        console.log("PASS Chrome: legacy party bill and customer visible, failed financial lookup blocks payment, successful polling restores it");
      });
    }
    await api("/api/checkouts", { body: { tableId: nine.tableId, expectedSessionId: nine.sessionId,
      action: "CANCEL_PAYMENT", paymentId: paid.payments[0].paymentId } });
    await verify(commonName);
    await api(groupPath, { method: "DELETE" });
    for (const [visit, total] of [[nine, 27000], [ten, 16000]]) {
      const { data } = await api(checkoutPath(visit));
      assert.equal(data.isPartyBill, false);
      assert.equal(data.total, total);
      assert.equal(data.displayCustomerName, commonName);
    }
    console.log("PASS legacy group: 9·10 checkout, customer policies, two POS sessions, partial payment and cancellation, release to individual bills");

    const copyTableId = await create("tables", "INSERT INTO dining_tables (table_no,capacity,is_active) VALUES (?,4,1)", [tag]);
    await api(`/api/table-sessions/${nine.sessionId}/copy-orders`, { body: { destinationTableIds: [copyTableId] } });
    const [copy] = await run("SELECT session_id AS sessionId,group_id AS groupId FROM table_sessions WHERE table_id=?", [copyTableId]);
    fixtures.visits.push(copy.sessionId);
    fixtures.copiedGroupId = copy.groupId;
    const copiedBill = (await api(checkoutPath(nine))).data;
    assert.equal(copiedBill.isPartyBill, true);
    assert.equal(copiedBill.total, 54000);
    assert.deepEqual(new Set(copiedBill.sessionIds), new Set([nine.sessionId, copy.sessionId]));
    console.log("PASS legacy order copy: new party and copied order included in checkout");
  }
} finally {
  try {
    for (const id of fixtures.visits) {
      const checkouts = await run(`SELECT DISTINCT ci.checkout_id FROM checkout_items ci
        JOIN order_items USING(order_item_id) JOIN orders USING(order_id) WHERE session_id=?`, [id]);
      for (const row of checkouts) {
        await run("DELETE a FROM payment_session_allocations a JOIN payments p USING(payment_id) WHERE p.checkout_id=?", [row.checkout_id]);
        await run("DELETE FROM payments WHERE checkout_id=?", [row.checkout_id]);
        await run("DELETE FROM checkout_items WHERE checkout_id=?", [row.checkout_id]);
        await run("DELETE FROM checkouts WHERE checkout_id=?", [row.checkout_id]);
      }
      await run("DELETE i FROM order_items i JOIN orders o USING(order_id) WHERE o.session_id=?", [id]);
      await run("DELETE FROM orders WHERE session_id=?", [id]);
      await run("DELETE FROM table_sessions WHERE session_id=?", [id]);
    }
    for (const id of [groupId, fixtures.copiedGroupId].filter(Boolean)) {
      await run("DELETE FROM party_groups WHERE group_id=? AND created_by_staff_id=?", [id, staffId]);
    }
    for (const id of fixtures.tables) await run("DELETE FROM dining_tables WHERE table_id=?", [id]);
    for (const id of fixtures.menus) await run("DELETE FROM menus WHERE menu_id=?", [id]);
    for (const id of fixtures.customers) await run("DELETE FROM customers WHERE customer_id=?", [id]);
    for (const id of fixtures.staffSessions) await run("DELETE FROM staff_sessions WHERE staff_session_id=?", [id]);
    for (const id of fixtures.trust) await run("DELETE FROM program_trust_tokens WHERE token_id=?", [id]);
    if (staffId) await run("DELETE FROM staff WHERE staff_id=? AND staff_code=?", [staffId, tag]);
  } finally {
    await db.end();
  }
}
