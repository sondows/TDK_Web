import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { db, pool } from "../src/db/index.ts";
import { buildWaitOrderSnapshots, insertWaitOrderAsPosOrder } from "../src/lib/qr-wait-pos-order.ts";
import { previewOrderPromotions, readSessionPromotionSummary } from "../src/lib/promotion-store.ts";

assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const abort = new Error("rollback synthetic QR approval fixture");
const tag = "QPR-" + randomUUID().slice(0, 8);
try {
  try {
    await db.transaction(async tx => {
      const [[database]] = await tx.execute(sql`SELECT DATABASE() AS name`);
      assert.equal(database.name, "TDK_POS_TEST");
      const [[staff]] = await tx.execute(sql`SELECT staff_id AS id FROM staff WHERE is_active=1 AND staff_id<>544 LIMIT 1`);
      assert.ok(staff);
      const [table] = await tx.execute(sql`INSERT INTO dining_tables (table_no,capacity,is_active) VALUES (${tag},4,1)`);
      const [visit] = await tx.execute(sql`INSERT INTO table_sessions (table_id,status,person_count) VALUES (${table.insertId},'OPEN',2)`);
      const sessionId = Number(visit.insertId);
      const input = [{ menuId: 1, qty: 2, options: [{ modifierOptionId: 31, qty: 1 }] },
        { menuId: 7, qty: 1, options: [] }, { menuId: 18, qty: 3, options: [] }];
      const before = await previewOrderPromotions(tx, sessionId, input.map(item => ({
        menuId: item.menuId, quantity: item.qty, unitPrice: item.menuId === 1 ? 10000 : item.menuId === 7 ? 4000 : 1000,
      })));
      assert.equal(before.reduce((sum, item) => sum + item.additionalDiscount, 0), 1000);
      const snapshots = await buildWaitOrderSnapshots(tx, input);
      assert.equal(Number(snapshots.total), 27000);
      const orderId = await insertWaitOrderAsPosOrder(tx, sessionId, Number(staff.id), snapshots.snapshots, snapshots.total);
      const [events] = await tx.execute(sql`SELECT discount_delta AS delta FROM promotion_events WHERE session_id=${sessionId}`);
      assert.equal(events.length, 1);
      assert.equal(Number(events[0].delta), 1000);
      const summary = await readSessionPromotionSummary(tx, sessionId);
      assert.deepEqual([summary.gross, summary.discount, summary.expectedAmount], [27000, 1000, 26000]);
      assert.equal(summary.rules[0].allocations[0].orderId, orderId);
      assert.equal(summary.rules[0].allocations[0].amount, 1000);
      assert.equal(summary.rules[0].allocations[0].orderItemIds.length, 1);
      const extra = await previewOrderPromotions(tx, sessionId, [{ menuId: 18, quantity: 3, unitPrice: 1000 }]);
      assert.equal(extra[0].additionalDiscount, 1000);
      const otherSnapshots = await buildWaitOrderSnapshots(tx, [{ menuId: 18, qty: 3, options: [] }]);
      const secondOrderId = await insertWaitOrderAsPosOrder(tx, sessionId, Number(staff.id), otherSnapshots.snapshots, otherSnapshots.total);
      const after = await readSessionPromotionSummary(tx, sessionId);
      assert.deepEqual([after.gross, after.discount, after.expectedAmount], [30000, 2000, 28000]);
      assert.deepEqual(after.rules[0].allocations.map(item => item.orderId), [orderId, secondOrderId]);
      assert.equal(after.rules[0].unassignedAmount, 0);
      const itemId = after.rules[0].allocations[1].orderItemIds[0];
      await tx.execute(sql`INSERT INTO order_item_cancellations (order_item_id,cancelled_qty,cancelled_by_staff_id)
        VALUES (${itemId},1,${Number(staff.id)})`);
      const cancelled = await readSessionPromotionSummary(tx, sessionId);
      assert.equal(cancelled.discount, 1000);
      assert.deepEqual(cancelled.rules[0].allocations, []);
      assert.equal(cancelled.rules[0].unassignedAmount, 1000);
      const tag2 = tag + "-B";
      const [table2] = await tx.execute(sql`INSERT INTO dining_tables (table_no,capacity,is_active) VALUES (${tag2},4,1)`);
      const [visit2] = await tx.execute(sql`INSERT INTO table_sessions (table_id,status,person_count) VALUES (${table2.insertId},'OPEN',2)`);
      const session2 = Number(visit2.insertId);
      const firstTwo = await buildWaitOrderSnapshots(tx, [{ menuId: 18, qty: 2, options: [] }]);
      const firstOrder = await insertWaitOrderAsPosOrder(tx, session2, Number(staff.id), firstTwo.snapshots, firstTwo.total);
      const third = await buildWaitOrderSnapshots(tx, [{ menuId: 18, qty: 1, options: [] }]);
      const thirdOrder = await insertWaitOrderAsPosOrder(tx, session2, Number(staff.id), third.snapshots, third.total);
      const split = await readSessionPromotionSummary(tx, session2);
      assert.equal(split.discount, 1000);
      assert.deepEqual(split.rules[0].allocations.map(item => [item.orderId, item.amount]), [[thirdOrder, 1000]]);
      assert.notEqual(firstOrder, thirdOrder);
      await tx.execute(sql`UPDATE promotions SET enabled=0 WHERE promotion_id=${split.rules[0].promotionId}`);
      const frozen = await readSessionPromotionSummary(tx, session2);
      assert.equal(frozen.discount, 1000);
      assert.deepEqual(frozen.rules[0].allocations.map(item => [item.orderId, item.amount]), [[thirdOrder, 1000]]);
      const [[order]] = await tx.execute(sql`SELECT order_id AS id FROM orders WHERE order_id=${orderId} AND session_id=${sessionId}`);
      assert.ok(order);
      throw abort;
    }, { isolationLevel: "read committed" });
    assert.fail("transaction must roll back");
  } catch (error) {
    if (error !== abort) throw error;
  }
  const [[remaining]] = await pool.query("SELECT COUNT(*) AS n FROM dining_tables WHERE table_no=?", [tag]);
  assert.equal(Number(remaining.n), 0);
  console.log("TDK_POS_TEST rollback: QR approval shared order insertion, 27000-1000, additional order, event ledger PASS");
} finally {
  await pool.end();
}
