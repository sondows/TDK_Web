import assert from "node:assert/strict";
import { register } from "node:module";
import { setTimeout as delay } from "node:timers/promises";
import { drizzle } from "drizzle-orm/mysql2";

// Pause the real detail function immediately after its first SELECT resolves.
// The proxy and gate exist only in this test process, never in the API.
function gateFirstSelect(tx, ready, release) {
  let first = true;
  function wrap(builder) {
    return new Proxy(builder, { get(target, key) {
      if (key === "then") return (resolve, reject) => Promise.resolve(target).then(async rows => {
        ready.resolve();
        await release.promise;
        return rows;
      }).then(resolve, reject);
      const value = Reflect.get(target, key, target);
      if (typeof value !== "function") return value;
      return (...args) => {
        const result = Reflect.apply(value, target, args);
        return result && typeof result === "object" ? wrap(result) : result;
      };
    } });
  }
  return new Proxy(tx, { get(target, key) {
    const value = Reflect.get(target, key, target);
    if (key === "select") return (...args) => {
      const result = Reflect.apply(value, target, args);
      if (!first) return result;
      first = false;
      return wrap(result);
    };
    return typeof value === "function" ? value.bind(target) : value;
  } });
}

async function within(promise, label) {
  const controller = new AbortController();
  try { return await Promise.race([promise, delay(20000, null, { signal: controller.signal }).then(() => { throw new Error(`Timeout: ${label}`); })]); }
  finally { controller.abort(); }
}

export async function verifyHosDetailConsistency({ call, table, order, sea, cancelQty, readBill, act, cash, complete, pos, hos, query }) {
  assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
  register("./qr-promotion-test-loader.mjs", import.meta.url);
  const [{ pool }, { readHosTableDetail }] = await Promise.all([import("../src/db/index.ts"), import("../src/lib/hos-table-detail.ts")]);
  const detail = async visit => (await call(`/api/hos/tables/${visit.id}`, { cookie: hos })).data;
  const compare = value => ({ session: value.session, orders: value.orders, amounts: value.confirmedAmounts,
    discounts: value.confirmedDiscounts, snapshot: value.orderSnapshot });
  const cases = [
    ["추가 주문", async visit => { await order(visit.sessionId, [sea(1)]); }, [4000, 1000, 0, 3000]],
    ["부분 취소 및 행사 재계산", async (visit, placed) => { await cancelQty(visit, placed.orderId, 1); }, [2000, 0, 0, 2000]],
    ["회차 금액 할인", async visit => { await call(`/api/table-sessions/${visit.sessionId}/discounts`, { cookie: pos, body: { discounts: [{ type: "AMOUNT", amount: 250 }] } }); }, [3000, 1000, 250, 1750]],
    ["회차 종료 및 재개", async visit => {
      let bill = await readBill(visit);
      await act(visit, bill, cash(bill.total));
      bill = await readBill(visit);
      await act(visit, bill, complete);
      const reopened = await call("/api/table-sessions", { cookie: pos, body: { tableId: visit.id, personCount: 4, babyCount: 1 } });
      const newId = reopened.data.sessionId;
      await order(newId, [sea(1)]);
      console.log("TEST reopened session", { tableId: visit.id, previousSessionId: visit.sessionId, newSessionId: newId });
    }, [1000, 0, 0, 1000]],
  ];
  try {
    for (const [name, mutate, expected] of cases) {
      const visit = await table();
      const placed = await order(visit.sessionId, [sea(3)]);
      const before = await detail(visit);
      assert.deepEqual([before.confirmedAmounts.subtotal, before.confirmedAmounts.promotionDiscount,
        before.confirmedAmounts.sessionDiscountTotal, before.confirmedAmounts.finalTotal], [3000, 1000, 0, 2000]);
      const holder = await pool.getConnection();
      const ready = Promise.withResolvers();
      const release = Promise.withResolvers();
      let running;
      try {
        const [[identity]] = await holder.query("SELECT DATABASE() AS name, CONNECTION_ID() AS id");
        assert.equal(identity.name, "TDK_POS_TEST");
        const dedicated = drizzle({ client: holder });
        running = dedicated.transaction(tx => readHosTableDetail(gateFirstSelect(tx, ready, release), visit.id),
          { isolationLevel: "repeatable read", accessMode: "read only" });
        running.catch(() => {});
        await within(Promise.race([ready.promise, running.then(() => { throw new Error("Detail completed before first-read gate"); })]), `${name} first SELECT`);
        await within(mutate(visit, placed), `${name} independent commit`);
        const after = await detail(visit);
        assert.deepEqual([after.confirmedAmounts.subtotal, after.confirmedAmounts.promotionDiscount,
          after.confirmedAmounts.sessionDiscountTotal, after.confirmedAmounts.finalTotal], expected);
        if (name === "회차 종료 및 재개") {
          assert.notEqual(after.session.sessionId, visit.sessionId);
          assert.deepEqual([after.session.personCount, after.session.babyCount], [4, 1]);
          assert.ok(after.orders.every(row => row.sessionId === after.session.sessionId));
        } else assert.equal(after.session.sessionId, visit.sessionId);
        assert.notEqual(after.orderSnapshot, before.orderSnapshot, `${name}: snapshot must change`);
        release.resolve();
        const held = await within(running, `${name} held read`);
        assert.equal(held.status, 200);
        assert.deepEqual(compare(await held.json()), compare(before), `${name}: old transaction must remain internally consistent`);
        assert.deepEqual(compare(await detail(visit)), compare(after), `${name}: subsequent authenticated HTTP must show new state`);
        assert.ok((await query("SELECT DATABASE() AS name"))[0].name === "TDK_POS_TEST");
        console.log(`PASS repeatable-read ${name}: actual first SELECT gated, independent HTTP commit, old and new results consistent`);
      } finally {
        release.resolve();
        if (running) await running.catch(() => {});
        holder.release();
      }
    }
  } finally { await pool.end(); }
}
