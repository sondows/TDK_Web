import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { register } from "node:module";
import { setTimeout as delay } from "node:timers/promises";
import { drizzle } from "drizzle-orm/mysql2";
import "next/dist/server/node-environment-baseline.js";
import { createRequestStoreForAPI } from "next/dist/server/async-storage/request-store.js";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external.js";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external.js";
import { NextRequest } from "next/server.js";

const checkoutPath = "/api/checkouts";
const cancellationPath = "/api/order-items/cancellations/batch";
const partyPath = "/api/table-sessions/party-groups";

async function within(promise, ms, description) {
  const timer = new AbortController();
  try {
    return await Promise.race([promise, delay(ms, undefined, { signal: timer.signal }).then(() => {
      throw new Error(`Timed out: ${description}`);
    })]);
  } finally {
    timer.abort();
  }
}

async function currentRowLockWaits(observer) {
  const [[row]] = await observer.query({ timeout: 4000, sql: "SHOW GLOBAL STATUS LIKE 'Innodb_row_lock_current_waits'" });
  assert.ok(row, "InnoDB row-lock wait counter is required for this test");
  return Number(row.Value);
}

async function waitForTableLock(observer, holderId, tableId, baseline, pending, businessLock = false, sessionLock = false) {
  const sql = sessionLock
    ? `select \`session_id\` from \`table_sessions\` where \`table_sessions\`.\`session_id\` = ${tableId} for update`
    : `select \`table_id\` from \`dining_tables\` where \`dining_tables\`.\`table_id\` = ${tableId} for update`;
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const observed = await Promise.race([
      pending.then(result => ({ result })),
      observer.query({ timeout: 4000, sql: `
        SELECT ID AS waiter, TIME_MS AS statementMs FROM information_schema.PROCESSLIST
        WHERE ID<>? AND DB='TDK_POS_TEST' AND ${businessLock ? "LOWER(TRIM(INFO)) LIKE ?" : "LOWER(TRIM(INFO))=?"}` },
      [holderId, businessLock ? "select % from `business_session_mutex`%for update" : sql]).then(([rows]) => ({ rows })),
    ]);
    if (observed.result) assert.fail(`HTTP returned ${observed.result.response.status} before the expected row lock wait`);
    const [match] = observed.rows;
    if (match && Number(match.statementMs) >= 100) {
      const waits = await currentRowLockWaits(observer);
      if (waits > baseline) return { ...match, holderId, tableId, baseline, waits };
    }
    await delay(120);
  }
  assert.fail(`No actual InnoDB lock wait on ${businessLock ? "business_session_mutex" : `dining_tables PRIMARY ${tableId}`} behind connection ${holderId}`);
}

async function visitSnapshot(query, visit) {
  const itemScope = "JOIN orders o USING(order_id) WHERE o.session_id=?";
  const checkoutScope = `SELECT ci.checkout_id FROM checkout_items ci JOIN order_items i USING(order_item_id) ${itemScope}
    UNION SELECT p.checkout_id FROM payments p JOIN payment_session_allocations a USING(payment_id) WHERE a.session_id=?`;
  const statements = {
    sessions: ["SELECT * FROM table_sessions WHERE table_id=? ORDER BY session_id", visit.id],
    orders: ["SELECT * FROM orders WHERE session_id=? ORDER BY order_id", visit.sessionId],
    items: [`SELECT i.* FROM order_items i ${itemScope} ORDER BY order_item_id`, visit.sessionId],
    options: [`SELECT x.* FROM order_item_options x JOIN order_items i USING(order_item_id) ${itemScope} ORDER BY order_item_option_id`, visit.sessionId],
    cancellations: [`SELECT c.* FROM order_item_cancellations c JOIN order_items i USING(order_item_id) ${itemScope} ORDER BY cancellation_id`, visit.sessionId],
    promotions: ["SELECT * FROM promotion_events WHERE session_id=? ORDER BY event_id", visit.sessionId],
    discounts: ["SELECT * FROM table_session_discounts WHERE session_id=? ORDER BY table_session_discount_id", visit.sessionId],
    kds: [`SELECT k.* FROM kds_tasks k ${itemScope} ORDER BY task_id`, visit.sessionId],
    checkouts: [`SELECT * FROM checkouts WHERE checkout_id IN (${checkoutScope}) ORDER BY checkout_id`, visit.sessionId, visit.sessionId],
    payments: [`SELECT * FROM payments WHERE checkout_id IN (${checkoutScope}) ORDER BY payment_id`, visit.sessionId, visit.sessionId],
    allocations: ["SELECT * FROM payment_session_allocations WHERE session_id=? ORDER BY payment_id", visit.sessionId],
    ledger: [`SELECT l.* FROM customer_prepaid_ledger l JOIN payments p USING(payment_id)
      WHERE p.checkout_id IN (${checkoutScope}) ORDER BY l.ledger_id`, visit.sessionId, visit.sessionId],
  };
  return Object.fromEntries(await Promise.all(Object.entries(statements).map(async ([name, [sql, ...args]]) =>
    [name, await query(sql, args)])));
}

function assertPayment(before, after, sessionId) {
  const { checkouts, payments, allocations, ...unchanged } = after;
  const { checkouts: priorCheckouts, payments: priorPayments, allocations: priorAllocations, ...baseline } = before;
  assert.deepEqual([priorCheckouts, priorPayments, priorAllocations], [[], [], []]);
  assert.deepEqual(unchanged, baseline);
  assert.equal(checkouts.length, 1);
  assert.equal(payments.length, 1);
  assert.equal(allocations.length, 1);
  assert.deepEqual([checkouts[0].status, Number(checkouts[0].total_amount), Number(checkouts[0].paid_amount)],
    ["PARTIALLY_PAID", 1750, 500]);
  assert.deepEqual([payments[0].checkout_id, payments[0].status, Number(payments[0].applied_amount)],
    [checkouts[0].checkout_id, "APPROVED", 500]);
  assert.deepEqual([allocations[0].payment_id, allocations[0].session_id, Number(allocations[0].applied_amount)],
    [payments[0].payment_id, sessionId, 500]);
}

function assertCancellation(before, after, staffId) {
  assert.equal(after.orders.length, 1);
  assert.equal(after.items.length, 1);
  assert.equal(after.cancellations.length, 1);
  assert.deepEqual([after.orders[0].status, Number(after.orders[0].total_amount)], ["CANCELLED", 0]);
  assert.deepEqual([after.items[0].status, after.items[0].qty, after.items[0].cancelled_by_staff_id], ["CANCELLED", 3, staffId]);
  const cancellation = after.cancellations[0];
  assert.deepEqual([cancellation.order_item_id, cancellation.cancelled_qty, cancellation.cancelled_by_staff_id],
    [after.items[0].order_item_id, 3, staffId]);
  for (const key of ["sessions", "promotions", "discounts", "kds", "checkouts", "payments", "allocations", "ledger"]) {
    assert.deepEqual(after[key], before[key], key);
  }
}

export async function testPaymentCancellationConcurrency({
  base, db: observer, query, call, table, order, sea, readBill, pos, secondPos, hos, staffId, trackParty, seedKds,
  visitOperationsConcurrency = false, trackMerge, cashOperationsConcurrency = false, trackCashCheck, hosFullConcurrency = false, trackModifierGroup,
}) {
  assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
  await currentRowLockWaits(observer);
  register("./qr-promotion-test-loader.mjs", import.meta.url);
  const [{ db, pool }, { POST: pay }, { POST: cancel }, { POST: group }, { OrderVisitScopeChanged }, { POST: cashCheck },
    { POST: hosFull }, { POST: addOrder }] = await Promise.all([
    import("../src/db/index.ts"),
    import("../src/app/api/checkouts/route.ts"),
    import("../src/app/api/order-items/cancellations/batch/route.ts"),
    import("../src/app/api/table-sessions/party-groups/route.ts"),
    import("../src/lib/order-visit-lock.ts"),
    import("../src/app/api/pos/cash-check/route.ts"),
    import("../src/app/api/hos/tables/[tableId]/cancel-all-orders/route.ts"),
    import("../src/app/api/table-sessions/[sessionId]/orders/route.ts"),
  ]);
  const handlers = { [checkoutPath]: pay, [cancellationPath]: cancel, [partyPath]: group, "/api/pos/cash-check": cashCheck };
  const read = visit => visitSnapshot(query, visit);
  const cancelRequest = visit => ({ path: cancellationPath, cookie: hos, headers: { "X-TDK-Program": "HOS" },
    body: { currentSessionId: visit.sessionId, reason: "고객 요청", cancellations: [{ orderItemId: visit.itemId, qty: 3 }] } });
  const payRequest = (visit, cookie = pos) => ({ path: checkoutPath, cookie,
    body: { tableId: visit.id, expectedSessionId: visit.sessionId, expectedBillVersion: visit.bill.billVersion,
      action: "PAY", methodCode: "CASH", amount: 500 } });
  const http = ({ path, ...options }) => call(path, { ...options, status: null });

  async function fixture(label) {
    const visit = await table();
    const { orderId } = await order(visit.sessionId, [sea(3)]);
    const [{ order_item_id: itemId }] = await query("SELECT order_item_id FROM order_items WHERE order_id=?", [orderId]);
    const taskId = await seedKds(orderId, itemId, label);
    await call(`/api/table-sessions/${visit.sessionId}/discounts`, { cookie: pos, body: { discounts: [{ type: "AMOUNT", amount: 250 }] } });
    const bill = await readBill(visit);
    assert.deepEqual([bill.gross, bill.total, bill.paid], [3000, 1750, 0]);
    console.log("TEST race fixture", { label, tableId: visit.id, sessionId: visit.sessionId, orderId, itemId, taskId });
    return { ...visit, itemId, bill };
  }

  async function race(label, requestA, requestB, { tableId, rollback = false, inspect, inspectIndependent, businessLock = false, sessionLock = false }) {
    const holder = await pool.getConnection();
    let running;
    let pending;
    const ready = Promise.withResolvers();
    const release = Promise.withResolvers();
    const original = db.transaction;
    let injectedRollback = false;
    let observedLock;
    try {
      const [[connection]] = await holder.query("SELECT DATABASE() AS name, CONNECTION_ID() AS id");
      assert.equal(connection.name, "TDK_POS_TEST");
      assert.notEqual(connection.id, observer.threadId);
      await holder.query("SET SESSION innodb_lock_wait_timeout=8");
      const dedicated = drizzle({ client: holder });
      // Gate only the first transaction in this local handler. Later transactions,
      // including the checkout response snapshot, use the original pool.
      db.transaction = (callback, config) => {
        db.transaction = original;
        return dedicated.transaction(async tx => {
          if (config?.isolationLevel) assert.equal(config.isolationLevel, "read committed");
          const result = await callback(tx);
          ready.resolve(result);
          const commit = await within(release.promise, 24_000, `${label} transaction release`);
          if (!commit) {
            injectedRollback = true;
            throw new Error("TEST_FORCED_ROLLBACK");
          }
          return result;
        }, config);
      };
      const url = new URL(requestA.path, base);
      const request = new NextRequest(url, { method: "POST", headers: { cookie: requestA.cookie,
        "content-type": "application/json", origin: base.origin, ...requestA.headers },
        body: JSON.stringify(requestA.body) });
      const fullMatch = requestA.path.match(/^\/api\/hos\/tables\/(\d+)\/cancel-all-orders$/);
      const orderMatch = requestA.path.match(/^\/api\/table-sessions\/(\d+)\/orders$/);
      const handler = fullMatch ? hosFull : orderMatch ? addOrder : handlers[requestA.path];
      const params = fullMatch ? { tableId: fullMatch[1] } : orderMatch ? { sessionId: orderMatch[1] } : {};
      running = workAsyncStorage.run({ route: requestA.path }, () => workUnitAsyncStorage.run(
        createRequestStoreForAPI(request, url), () => handler(request, { params: Promise.resolve(params) })));
      const gate = await within(Promise.race([
        ready.promise.then(written => ({ written })),
        running.then(response => ({ response })),
      ]), 13_000, `${label} first transaction writes`);
      if (gate.response) assert.fail(`${label} first handler returned ${gate.response.status} before the commit gate: ${JSON.stringify(await gate.response.json())}`);
      const inTransaction = (sql, args) => holder.execute({ sql, timeout: 4000 }, args).then(([rows]) => rows);
      await inspect(inTransaction, gate.written);
      let baseline;
      if (tableId !== undefined) {
        // The app account can observe its own statements without the PROCESS grant.
        // First prove the exact synthetic row is held, then observe the HTTP request
        // on that row and the concurrent InnoDB row-wait count before releasing A.
        await observer.beginTransaction();
        try {
          await assert.rejects(observer.execute({ timeout: 4000,
            sql: businessLock ? "SELECT mutex_id FROM business_session_mutex WHERE mutex_id=? FOR UPDATE NOWAIT" : sessionLock ?
              "SELECT session_id FROM table_sessions WHERE session_id=? FOR UPDATE NOWAIT" :
              "SELECT table_id FROM dining_tables WHERE table_id=? FOR UPDATE NOWAIT" }, [businessLock ? 1 : tableId]),
          { code: "ER_LOCK_WAIT_TIMEOUT" });
        } finally {
          await observer.rollback();
        }
        baseline = await currentRowLockWaits(observer);
      }
      pending = http(requestB);
      pending.catch(() => {});
      let second;
      if (tableId !== undefined) {
        observedLock = await waitForTableLock(observer, connection.id, tableId, baseline, pending, businessLock, sessionLock);
        console.log(`${label} InnoDB LOCK WAIT ${businessLock ? "business mutex" : sessionLock ? "visit session" : "visit table"}`, observedLock);
      } else {
        second = await within(pending, 10_000, `${label} independent HTTP completion before first commit`);
        assert.equal(second.response.status, 200, JSON.stringify(second.data));
        await inspectIndependent();
        console.log(`${label} independent HTTP completed before holder ${connection.id} was released`);
      }
      release.resolve(!rollback);
      const [firstResponse, result] = await Promise.all([running, second ?? pending]);
      const firstBody = await firstResponse.json();
      if (rollback) {
        assert.ok(injectedRollback);
        assert.equal(firstResponse.status, requestA.path === checkoutPath ? 500 : 409, JSON.stringify(firstBody));
      } else {
        assert.equal(firstResponse.status, 200, JSON.stringify(firstBody));
      }
      return { first: firstBody, second: result };
    } finally {
      release.resolve(false);
      await Promise.allSettled([running, pending]);
      db.transaction = original;
      try {
        await holder.rollback();
        if (observedLock) {
          const [[thread]] = await observer.execute("SELECT INFO AS info FROM information_schema.PROCESSLIST WHERE ID=?", [observedLock.waiter]);
          assert.doesNotMatch(thread?.info ?? "", /select `table_id` from `dining_tables` .* for update$/i,
            `${label} HTTP row-lock query still running after release`);
        }
      } finally {
        // The dedicated connection has a test-specific lock timeout and is not reused.
        holder.destroy();
      }
    }
  }

  try {
    const [[poolDb]] = await pool.query("SELECT DATABASE() AS name");
    assert.equal(poolDb.name, "TDK_POS_TEST");
    if (hosFullConcurrency) {
      const fullRequest = async visit => {
        const { data } = await call(`/api/hos/tables/${visit.id}`, { cookie: hos });
        return { path: `/api/hos/tables/${visit.id}/cancel-all-orders`, cookie: hos,
          body: { sessionId: visit.sessionId, orderSnapshot: data.orderSnapshot } };
      };
      const paymentFirst = await fixture("D1");
      const beforeD1 = await read(paymentFirst);
      const d1 = await race("D1", payRequest(paymentFirst), await fullRequest(paymentFirst), { tableId: paymentFirst.id,
        inspect: async inTransaction => assertPayment(beforeD1, await visitSnapshot(inTransaction, paymentFirst), paymentFirst.sessionId) });
      assert.equal(d1.second.response.status, 409, JSON.stringify(d1.second.data));
      assertPayment(beforeD1, await read(paymentFirst), paymentFirst.sessionId);
      console.log("PASS D1: committed payment blocks waiting HOS full cancellation");

      const cancelFirst = await fixture("D2");
      const beforeD2 = await read(cancelFirst);
      const d2 = await race("D2", await fullRequest(cancelFirst), payRequest(cancelFirst), { tableId: cancelFirst.id,
        inspect: async inTransaction => assertCancellation(beforeD2, await visitSnapshot(inTransaction, cancelFirst), staffId) });
      assert.equal(d2.second.response.status, 409, JSON.stringify(d2.second.data));
      assertCancellation(beforeD2, await read(cancelFirst), staffId);
      console.log("PASS D2: committed HOS full cancellation blocks waiting stale payment");

      const added = await fixture("D3");
      const staleFull = await fullRequest(added);
      const d3 = await race("D3", { path: `/api/table-sessions/${added.sessionId}/orders`, cookie: pos,
        body: { requestId: randomUUID(), items: [sea(1)] } }, staleFull, { tableId: added.sessionId, sessionLock: true,
        inspect: async inTransaction => assert.equal((await inTransaction("SELECT COUNT(*) n FROM orders WHERE session_id=?", [added.sessionId]))[0].n, 2) });
      assert.equal(d3.second.response.status, 409, JSON.stringify(d3.second.data));
      assert.equal((await query("SELECT COUNT(*) n FROM orders WHERE session_id=? AND status='ACCEPTED'", [added.sessionId]))[0].n, 2);
      assert.equal((await query("SELECT COUNT(*) n FROM order_item_cancellations WHERE order_item_id=?", [added.itemId]))[0].n, 0);
      console.log("PASS D3: committed POS order blocks waiting stale HOS snapshot");

      const duplicateFull = await fixture("D4");
      const duplicateBefore = await read(duplicateFull);
      const duplicateRequest = await fullRequest(duplicateFull);
      const d4 = await race("D4", duplicateRequest, duplicateRequest, { tableId: duplicateFull.id,
        inspect: async inTransaction => assertCancellation(duplicateBefore, await visitSnapshot(inTransaction, duplicateFull), staffId) });
      assert.equal(d4.second.response.status, 409, JSON.stringify(d4.second.data));
      assertCancellation(duplicateBefore, await read(duplicateFull), staffId);
      console.log("PASS D4: waiting duplicate HOS request rejected after one cancellation");

      const rollbackVisit = await fixture("F");
      const groupInsert = await query("INSERT INTO modifier_groups (pos_name,min_select,max_select,is_required,is_active) VALUES (?,0,1,0,1)", [`rollback-${rollbackVisit.id}`]);
      const groupId = Number(groupInsert.insertId);
      trackModifierGroup(groupId);
      await query("INSERT INTO menu_modifier_groups (menu_id,modifier_group_id) VALUES (?,?)", [sea(1).menuId, groupId]);
      const optionInsert = await query("INSERT INTO modifier_options (modifier_group_id,pos_name,price_delta) VALUES (?,?,300)", [groupId, "rollback option"]);
      await order(rollbackVisit.sessionId, [{ ...sea(1), options: [{ modifierOptionId: Number(optionInsert.insertId), qty: 1 }] }]);
      const rollbackBefore = await read(rollbackVisit);
      assert.equal(rollbackBefore.options.length, 1);
      await race("F", await fullRequest(rollbackVisit), { path: "/api/db-test" }, { rollback: true,
        inspect: async inTransaction => {
          const tentative = await visitSnapshot(inTransaction, rollbackVisit);
          assert.equal(tentative.orders.length, 2);
          assert.equal(tentative.cancellations.length, 2);
          assert.ok(tentative.orders.every(row => row.status === "CANCELLED"));
          assert.ok(tentative.cancellations.every(row => row.cancelled_by_staff_id === staffId));
        },
        inspectIndependent: async () => assert.deepEqual(await read(rollbackVisit), rollbackBefore) });
      assert.deepEqual(await read(rollbackVisit), rollbackBefore);
      console.log("PASS F: forced rollback after HOS cancellation writes leaves all observed business rows unchanged");
      return;
    }
    if (cashOperationsConcurrency) {
      const cashVisit = await fixture("B1-cash");
      const cashPreview = (await call("/api/pos/cash-check", { cookie: pos })).data;
      assert.ok(Number.isSafeInteger(cashPreview.expectedCash), "A configured opening fund is needed without changing existing cash records");
      const [openingBefore] = await query("SELECT * FROM cash_opening_funds WHERE business_date=?", [cashPreview.businessDate]);
      assert.ok(openingBefore);
      const key = randomUUID();
      trackCashCheck(key);
      const fund = { otherAmount: 0, counts: { 50000: 0, 10000: 0, 5000: 0, 1000: 0, 500: 0, 100: 0 } };
      const b1 = await race("B1", { path: "/api/pos/cash-check", cookie: pos,
        body: { ...fund, businessDate: cashPreview.businessDate, expectedCash: cashPreview.expectedCash, requestKey: key } },
      payRequest(cashVisit), { tableId: cashVisit.id, businessLock: true,
        inspect: async inTransaction => {
          const rows = await inTransaction(`SELECT audit_log_id FROM audit_logs WHERE staff_id=? AND entity_type='CASH_CHECK'
            AND JSON_UNQUOTE(JSON_EXTRACT(description,'$.requestKey'))=?`, [staffId, key]);
          assert.equal(rows.length, 1);
        },
      });
      assert.equal(b1.second.response.status, 200, JSON.stringify(b1.second.data));
      assert.equal((await readBill(cashVisit)).paid, 500);
      assert.equal(b1.first.check.expectedCash, cashPreview.expectedCash);
      assert.equal((await call("/api/pos/cash-check", { cookie: pos })).data.expectedCash, cashPreview.expectedCash + 500);
      assert.deepEqual(await query("SELECT * FROM cash_opening_funds WHERE business_date=?", [cashPreview.businessDate]), [openingBefore]);
      assert.equal((await query(`SELECT COUNT(*) n FROM audit_logs WHERE staff_id=? AND entity_type='CASH_CHECK'
        AND JSON_UNQUOTE(JSON_EXTRACT(description,'$.requestKey'))=?`, [staffId, key]))[0].n, 1);
      console.log("PASS B1: cash check commits before waiting cash payment; opening fund unchanged and audit unique");

      const closingVisit = await fixture("B2-cash");
      const closingPreview = (await call("/api/pos/business-session/close", { cookie: pos })).data.preview;
      const closeKey = randomUUID();
      const closingsBefore = await query("SELECT daily_closing_id FROM daily_closing_snapshots WHERE sales_date=? ORDER BY daily_closing_id", [closingPreview.businessDate]);
      const b2 = await race("B2", payRequest(closingVisit), { path: "/api/pos/business-session/close", cookie: pos,
        body: { businessDate: closingPreview.businessDate, previousClosingCount: closingPreview.previousClosingCount, requestKey: closeKey } }, {
        tableId: closingVisit.id, businessLock: true,
        inspect: async inTransaction => {
          const rows = await inTransaction("SELECT applied_amount FROM payment_session_allocations WHERE session_id=?", [closingVisit.sessionId]);
          assert.deepEqual(rows.map(row => Number(row.applied_amount)), [500]);
        },
      });
      assert.equal(b2.second.response.status, 409, JSON.stringify(b2.second.data));
      assert.match(b2.second.data.message, /완료되지 않은 주문 또는 결제/);
      assert.equal((await readBill(closingVisit)).paid, 500);
      assert.equal((await call("/api/pos/cash-check", { cookie: pos })).data.expectedCash, cashPreview.expectedCash + 1000);
      assert.deepEqual(await query("SELECT daily_closing_id FROM daily_closing_snapshots WHERE sales_date=? ORDER BY daily_closing_id", [closingPreview.businessDate]), closingsBefore);
      assert.deepEqual(await query("SELECT * FROM cash_opening_funds WHERE business_date=?", [cashPreview.businessDate]), [openingBefore]);
      console.log("PASS B2: cash payment commits before waiting closing; closing blocks open visit and no closing record is written");
      return;
    }
    if (visitOperationsConcurrency) {
      const destination = await fixture("C1-destination");
      const source = await fixture("C1-source");
      trackMerge(source.sessionId, destination.sessionId);
      await call(`/api/table-sessions/${source.sessionId}/merge`, { cookie: pos, body: { destinationTableId: destination.id } });
      destination.bill = await readBill(destination);
      const [merge] = await query("SELECT merge_id FROM table_session_merges WHERE source_session_id=? AND destination_session_id=? AND status='ACTIVE'", [source.sessionId, destination.sessionId]);
      const c1 = await race("C1", payRequest(destination), { path: `/api/table-session-merges/${merge.merge_id}/separate`,
        cookie: pos, body: { destinationTableId: source.id } }, {
        tableId: destination.id,
        inspect: async inTransaction => {
          const rows = await inTransaction("SELECT applied_amount FROM payment_session_allocations WHERE session_id=?", [destination.sessionId]);
          assert.deepEqual(rows.map(row => Number(row.applied_amount)), [500]);
        },
      });
      assert.equal(c1.second.response.status, 200, JSON.stringify(c1.second.data));
      assert.equal((await query("SELECT status FROM table_session_merges WHERE merge_id=?", [merge.merge_id]))[0].status, "SEPARATED");
      assert.deepEqual([(await readBill(destination)).paid, (await readBill(source)).paid], [500, 0]);
      console.log("PASS C1: payment commits before waiting separation; allocation and separated sessions preserved");

      const moving = await fixture("C2-source");
      const moveTarget = await table(false);
      const c2 = await race("C2", cancelRequest(moving), { path: `/api/table-sessions/${moving.sessionId}/move`, method: "PATCH",
        cookie: pos, body: { destinationTableId: moveTarget.id } }, {
        tableId: moving.id,
        inspect: async inTransaction => {
          const rows = await inTransaction("SELECT status FROM orders WHERE session_id=?", [moving.sessionId]);
          assert.equal(rows[0].status, "CANCELLED");
        },
      });
      assert.equal(c2.second.response.status, 200, JSON.stringify(c2.second.data));
      const [moved] = await query("SELECT table_id,status FROM table_sessions WHERE session_id=?", [moving.sessionId]);
      assert.deepEqual([moved.table_id, moved.status], [moveTarget.id, "OPEN"]);
      assert.equal((await query("SELECT COUNT(*) n FROM order_item_cancellations WHERE order_item_id=?", [moving.itemId]))[0].n, 1);
      console.log("PASS C2: cancellation commits before waiting move; original session and cancellation preserved");

      const copying = await fixture("C3-source");
      const copyTarget = await table(false);
      const c3 = await race("C3", payRequest(copying), { path: `/api/table-sessions/${copying.sessionId}/copy-orders`,
        cookie: pos, body: { destinationTableIds: [copyTarget.id] } }, {
        tableId: copying.id, businessLock: true,
        inspect: async inTransaction => {
          const rows = await inTransaction("SELECT applied_amount FROM payment_session_allocations WHERE session_id=?", [copying.sessionId]);
          assert.deepEqual(rows.map(row => Number(row.applied_amount)), [500]);
        },
      });
      assert.equal(c3.second.response.status, 409, JSON.stringify(c3.second.data));
      assert.equal((await query("SELECT COUNT(*) n FROM table_sessions WHERE table_id=?", [copyTarget.id]))[0].n, 0);
      assert.equal((await readBill(copying)).paid, 500);
      console.log("PASS C3: payment commits before copy waiting on business mutex; copy rejected without destination order");
      return;
    }
    const expectedCheckoutIds = [];
    for (const [label, paymentFirst, rollback] of [["A", true, false], ["B", false, false], ["C", true, true], ["D", false, true]]) {
      const visit = await fixture(label);
      const before = await read(visit);
      const payment = payRequest(visit, paymentFirst ? pos : secondPos);
      const cancellation = cancelRequest(visit);
      let tentative;
      const { second } = await race(label, paymentFirst ? payment : cancellation, paymentFirst ? cancellation : payment, {
        tableId: visit.id, rollback,
        inspect: async inTransaction => {
          tentative = await visitSnapshot(inTransaction, visit);
          if (paymentFirst) assertPayment(before, tentative, visit.sessionId);
          else assertCancellation(before, tentative, staffId);
          assert.deepEqual(await read(visit), before);
        },
      });
      assert.equal(second.response.status, rollback ? 200 : 409, JSON.stringify(second.data));
      if (!rollback) assert.match(second.data.message, paymentFirst ? /결제 내역이 있어 전체 주문을 취소할 수 없습니다/ : /결제 대상 금액이 변경되었습니다/);
      const after = await read(visit);
      if (paymentFirst !== rollback) assertPayment(before, after, visit.sessionId);
      else assertCancellation(before, after, staffId);
      if (after.checkouts[0]) expectedCheckoutIds.push(after.checkouts[0].checkout_id);
      if (!rollback) assert.deepEqual(after, tentative);
      if (rollback) {
        const candidateId = paymentFirst ? tentative.payments[0].payment_id : tentative.cancellations[0].cancellation_id;
        const sql = paymentFirst ? "SELECT 1 FROM payments WHERE payment_id=?" : "SELECT 1 FROM order_item_cancellations WHERE cancellation_id=?";
        assert.deepEqual(await query(sql, [candidateId]), [], "tentative row from the rolled-back transaction");
        if (paymentFirst) assert.deepEqual(await query("SELECT 1 FROM checkouts WHERE checkout_id=?", [tentative.checkouts[0].checkout_id]), []);
      }
      const confirmed = await readBill(visit);
      assert.deepEqual([confirmed.gross, confirmed.total, confirmed.paid], paymentFirst !== rollback ? [3000, 1750, 500] : [0, 0, 0]);
      assert.equal(confirmed.discounts.filter(entry => entry.type === "PROMOTION").reduce((sum, row) => sum + row.amount, 0),
        paymentFirst !== rollback ? 1000 : 0);
      console.log(`PASS ${label}: waiter HTTP ${second.response.status}, final total ${confirmed.total}, paid ${confirmed.paid}`, {
        checkoutId: after.checkouts[0]?.checkout_id, paymentId: after.payments[0]?.payment_id,
        cancellationId: after.cancellations[0]?.cancellation_id,
        rolledBackCheckoutId: rollback && tentative.checkouts[0]?.checkout_id || undefined,
        rolledBackPaymentId: rollback && tentative.payments[0]?.payment_id || undefined,
        rolledBackCancellationId: rollback && tentative.cancellations[0]?.cancellation_id || undefined,
      });
    }

    const left = await fixture("E-left");
    const right = await fixture("E-right");
    const beforeParty = await Promise.all([read(left), read(right)]);
    const { first: party, second: stalePayment } = await race("E", { path: partyPath, cookie: pos,
      body: { tableIds: [left.id, right.id] } }, payRequest(left, secondPos), {
      tableId: left.id,
      inspect: async (inTransaction, result) => {
        assert.ok(result.groupId);
        trackParty(result.groupId);
        const newGroups = await inTransaction("SELECT group_id FROM table_sessions WHERE session_id IN (?,?) ORDER BY session_id", [left.sessionId, right.sessionId]);
        assert.deepEqual(newGroups.map(row => row.group_id), [result.groupId, result.groupId]);
        assert.deepEqual(await Promise.all([read(left), read(right)]), beforeParty);
      },
    });
    assert.equal(stalePayment.response.status, 409, JSON.stringify(stalePayment.data));
    assert.equal(stalePayment.data.message, new OrderVisitScopeChanged().message);
    const afterParty = await Promise.all([read(left), read(right)]);
    assert.deepEqual(afterParty, beforeParty.map(before => ({ ...before, sessions: [{ ...before.sessions[0], group_id: party.groupId }] })));
    const groupedBill = await readBill(left);
    assert.deepEqual([groupedBill.total, groupedBill.paid], [3500, 0]);
    assert.deepEqual(new Set(groupedBill.sessionIds), new Set([left.sessionId, right.sessionId]));
    console.log("PASS E: party committed, stale payment HTTP 409 (scope changed), both visits unchanged except group membership");

    const duplicate = await fixture("F");
    const beforeDuplicate = await read(duplicate);
    let committedCancellation;
    const { second: repeated } = await race("F", cancelRequest(duplicate), cancelRequest(duplicate), {
      tableId: duplicate.id,
      inspect: async inTransaction => {
        committedCancellation = await visitSnapshot(inTransaction, duplicate);
        assertCancellation(beforeDuplicate, committedCancellation, staffId);
      },
    });
    assert.equal(repeated.response.status, 409, JSON.stringify(repeated.data));
    assert.match(repeated.data.message, /취소할 수 없는 주문이 포함되어 있습니다/);
    assert.deepEqual(await read(duplicate), committedCancellation);
    console.log("PASS F: duplicate cancellation HTTP 409, exactly one history row and 3 cancelled units");

    const heldVisit = await fixture("G-held");
    const independent = await fixture("G-independent");
    const [beforeHeld, beforeIndependent] = await Promise.all([read(heldVisit), read(independent)]);
    assert.ok([...beforeHeld.sessions, ...beforeIndependent.sessions].every(row => row.group_id === null));
    await race("G", cancelRequest(heldVisit), payRequest(independent, secondPos), {
      inspect: async inTransaction => assertCancellation(beforeHeld, await visitSnapshot(inTransaction, heldVisit), staffId),
      inspectIndependent: async () => {
        assert.deepEqual(await read(heldVisit), beforeHeld);
        assertPayment(beforeIndependent, await read(independent), independent.sessionId);
      },
    });
    const [cancelled, paid] = await Promise.all([read(heldVisit), read(independent)]);
    assertCancellation(beforeHeld, cancelled, staffId);
    assertPayment(beforeIndependent, paid, independent.sessionId);
    expectedCheckoutIds.push(paid.checkouts[0].checkout_id);
    console.log("PASS G: independent payment committed during the other table's uncommitted cancellation", {
      checkoutId: paid.checkouts[0].checkout_id, paymentId: paid.payments[0].payment_id, cancellationId: cancelled.cancellations[0].cancellation_id,
    });
    const allCheckouts = await query("SELECT checkout_id FROM checkouts WHERE created_by_staff_id=? ORDER BY checkout_id", [staffId]);
    assert.deepEqual(allCheckouts.map(row => row.checkout_id), expectedCheckoutIds);
  } finally {
    await pool.end();
  }
}
