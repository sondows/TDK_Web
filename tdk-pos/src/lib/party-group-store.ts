import { and, eq, inArray, sql } from "drizzle-orm";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type { db } from "@/db";
import { checkoutItems, checkouts, orderItems, orders, partyGroups, paymentSessionAllocations, payments } from "@/db/schema";

type Executor = Pick<typeof db, "execute">;
type PartyGroupRow = RowDataPacket & {
  status: "ACTIVE" | "RELEASED";
  party_customer_id?: number | string | null;
};

export async function readPartyGroup(executor: Executor, groupId: number, lock = false) {
  // The optional party customer column is only present after its migration.
  const [rows] = await executor.execute(sql`
    SELECT g.* FROM ${partyGroups} AS g
    WHERE g.group_id=${groupId} LIMIT 1 ${lock ? sql`FOR UPDATE` : sql.empty()}
  `);
  if (!Array.isArray(rows)) throw new Error("Party group lookup did not return rows");
  const row = (rows as PartyGroupRow[])[0];
  if (!row) return null;
  return {
    status: row.status,
    hasCustomerColumn: row.party_customer_id !== undefined,
    customerId: row.party_customer_id == null ? null : Number(row.party_customer_id),
  };
}

export async function createPartyGroup(executor: Executor, staffId: number | null) {
  const [result] = await executor.execute<ResultSetHeader>(sql`
    INSERT INTO ${partyGroups} (status, created_by_staff_id) VALUES ('ACTIVE', ${staffId})
  `);
  return Number(result.insertId);
}

type PartyTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

// Call while holding the affected visit locks. Checkout uses the same locks before collecting payment.
export async function preparePartyMembershipChange(tx: PartyTx, sessionIds: number[]) {
  if (!sessionIds.length) return true;
  const allocated = await tx.select({ id: payments.paymentId }).from(paymentSessionAllocations)
    .innerJoin(payments, eq(payments.paymentId, paymentSessionAllocations.paymentId))
    .where(and(inArray(paymentSessionAllocations.sessionId, sessionIds), eq(payments.status, "APPROVED"))).limit(1);
  if (allocated.length) return false;

  const linked = await tx.selectDistinct({ id: checkouts.checkoutId }).from(orders)
    .innerJoin(orderItems, eq(orderItems.orderId, orders.orderId))
    .innerJoin(checkoutItems, eq(checkoutItems.orderItemId, orderItems.orderItemId))
    .innerJoin(checkouts, eq(checkouts.checkoutId, checkoutItems.checkoutId))
    .where(and(inArray(orders.sessionId, sessionIds), inArray(checkouts.status, ["OPEN", "PARTIALLY_PAID", "PAID"])));
  if (!linked.length) return true;
  const ids = linked.map(row => row.id);
  const approved = await tx.select({ id: payments.paymentId }).from(payments)
    .where(and(inArray(payments.checkoutId, ids), eq(payments.status, "APPROVED"))).limit(1);
  if (approved.length) return false;

  // Keep cancelled tender and line history, but prevent the old checkout from being reused with a new scope.
  await tx.update(checkouts).set({ status: "CANCELLED" })
    .where(and(inArray(checkouts.checkoutId, ids), eq(checkouts.status, "OPEN"), eq(checkouts.paidAmount, "0.00")));
  return true;
}
