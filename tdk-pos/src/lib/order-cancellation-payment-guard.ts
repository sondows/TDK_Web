import "server-only";

import { and, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { checkoutItems, checkouts, orderItemCancellations, orderItems, orders, paymentSessionAllocations, payments, tableSessionDiscounts } from "@/db/schema";
import { readSessionPromotionSummary } from "@/lib/promotion-store";
import { summarizeSessionFinancials } from "@/lib/table-session-financials";

type CancellationTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** The caller must hold the relevant session locks until cancellation commits. */
export async function assertNoActiveCancellationPayment(tx: CancellationTx, sessionIds: number[]) {
  if (!sessionIds.length) return;
  const [allocated] = await tx.select({ id: payments.paymentId }).from(paymentSessionAllocations)
    .innerJoin(payments, eq(payments.paymentId, paymentSessionAllocations.paymentId))
    .where(and(inArray(paymentSessionAllocations.sessionId, sessionIds), inArray(payments.status, ["PENDING", "APPROVED"])))
    .limit(1);
  if (allocated) throw new Error("결제 내역이 있어 전체 주문을 취소할 수 없습니다. 결제를 취소한 후 다시 시도해 주세요.");

  const [linked] = await tx.select({ id: checkouts.checkoutId }).from(checkoutItems)
    .innerJoin(orderItems, eq(orderItems.orderItemId, checkoutItems.orderItemId))
    .innerJoin(orders, eq(orders.orderId, orderItems.orderId))
    .innerJoin(checkouts, eq(checkouts.checkoutId, checkoutItems.checkoutId))
    .where(and(inArray(orders.sessionId, sessionIds), or(
      eq(checkouts.status, "PAID"),
      and(isNotNull(checkouts.completedAt), inArray(checkouts.status, ["OPEN", "PARTIALLY_PAID", "PAID"])),
      sql`EXISTS (SELECT 1 FROM payments p WHERE p.checkout_id = ${checkouts.checkoutId}
        AND p.status IN ('PENDING','APPROVED') AND NOT EXISTS
        (SELECT 1 FROM payment_session_allocations a WHERE a.payment_id = p.payment_id))`,
    )))
    .limit(1);
  if (linked) throw new Error("결제 내역이 있어 전체 주문을 취소할 수 없습니다. 결제를 취소한 후 다시 시도해 주세요.");
}

/** Called after the tentative cancellation, before commit, with the session locks held. */
export async function assertCancellationDoesNotExceedPaid(tx: CancellationTx, sessionIds: number[]) {
  if (!sessionIds.length) return;
  const paidRows = await tx.select({ sessionId: paymentSessionAllocations.sessionId, amount: paymentSessionAllocations.appliedAmount, status: payments.status })
    .from(paymentSessionAllocations).innerJoin(payments, eq(payments.paymentId, paymentSessionAllocations.paymentId))
    .where(and(inArray(paymentSessionAllocations.sessionId, sessionIds), inArray(payments.status, ["PENDING", "APPROVED"])));
  if (paidRows.some(row => row.status === "PENDING")) throw new Error("결제 처리 중입니다. 결제 상태를 확인한 후 다시 시도해 주세요.");
  const paid = new Map<number, number>();
  for (const row of paidRows) paid.set(row.sessionId, (paid.get(row.sessionId) ?? 0) + Number(row.amount));
  const [legacy] = await tx.select({ id: payments.paymentId }).from(payments)
    .innerJoin(checkouts, eq(checkouts.checkoutId, payments.checkoutId))
    .innerJoin(checkoutItems, eq(checkoutItems.checkoutId, checkouts.checkoutId))
    .innerJoin(orderItems, eq(orderItems.orderItemId, checkoutItems.orderItemId))
    .innerJoin(orders, eq(orders.orderId, orderItems.orderId))
    .where(and(inArray(orders.sessionId, sessionIds), inArray(payments.status, ["PENDING", "APPROVED"]),
      sql`NOT EXISTS (SELECT 1 FROM payment_session_allocations a WHERE a.payment_id = ${payments.paymentId})`)).limit(1);
  if (legacy) throw new Error("결제 귀속을 확인할 수 없어 주문을 취소할 수 없습니다. 결제 내역을 확인해 주세요.");
  if (![...paid.values()].some(amount => amount > 0)) return;
  const rows = await tx.select({ sessionId: orders.sessionId, orderItemId: orderItems.orderItemId, qty: orderItems.qty,
    unitPrice: orderItems.unitPrice, itemType: orderItems.itemType, status: orderItems.status, orderStatus: orders.status })
    .from(orderItems).innerJoin(orders, eq(orders.orderId, orderItems.orderId)).where(inArray(orders.sessionId, sessionIds));
  const itemIds = rows.map(row => row.orderItemId);
  const cancellations = itemIds.length ? await tx.select({ itemId: orderItemCancellations.orderItemId, qty: orderItemCancellations.cancelledQty })
    .from(orderItemCancellations).where(inArray(orderItemCancellations.orderItemId, itemIds)) : [];
  const cancelled = new Map<number, number>();
  for (const row of cancellations) cancelled.set(row.itemId, (cancelled.get(row.itemId) ?? 0) + row.qty);
  const gross = new Map<number, number>();
  for (const row of rows) {
    if (row.orderStatus === "CANCELLED" || row.status === "CANCELLED" || row.itemType === "SERVICE") continue;
    gross.set(row.sessionId, (gross.get(row.sessionId) ?? 0) + Math.max(0, row.qty - (cancelled.get(row.orderItemId) ?? 0)) * Number(row.unitPrice));
  }
  const discounts = new Map<number, number>();
  const manual = await tx.select({ sessionId: tableSessionDiscounts.sessionId, amount: tableSessionDiscounts.discountAmount })
    .from(tableSessionDiscounts).where(inArray(tableSessionDiscounts.sessionId, sessionIds));
  for (const row of manual) discounts.set(row.sessionId, (discounts.get(row.sessionId) ?? 0) + Number(row.amount));
  for (const sessionId of sessionIds) {
    const promotion = await readSessionPromotionSummary(tx, sessionId);
    discounts.set(sessionId, (discounts.get(sessionId) ?? 0) + promotion.discount);
    const total = summarizeSessionFinancials({ sessionIds: [sessionId], grossBySessionId: gross,
      discountBySessionId: discounts, prepaidBySessionId: new Map() }).total;
    if ((paid.get(sessionId) ?? 0) > total) throw new Error("결제금액이 남은 주문금액을 초과하여 주문을 취소할 수 없습니다. 결제 취소 후 다시 시도해 주세요.");
  }
}
