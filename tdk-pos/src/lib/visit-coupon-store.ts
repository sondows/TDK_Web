import "server-only";

import { and, eq, inArray, sql } from "drizzle-orm";
import type { db } from "@/db";
import { paymentOtherDetails, paymentSessionAllocations, payments } from "@/db/schema";
import { isVisitCoupon, settleVisitTenders } from "@/lib/visit-coupon";

export async function readVisitTenders(reader: Pick<typeof db, "select">, ids: number[]) {
  const rows = ids.length ? await reader.select({
    paymentId: payments.paymentId, checkoutId: payments.checkoutId,
    sessionId: paymentSessionAllocations.sessionId, applied: paymentSessionAllocations.appliedAmount,
    submitted: paymentOtherDetails.submittedAmount, quantity: payments.customerCouponQuantity,
    balancePolicy: paymentOtherDetails.balancePolicySnapshot, cashChangeEnabled: paymentOtherDetails.cashChangeEnabledSnapshot,
    cashChange: paymentOtherDetails.cashChangeAmount,
    allocationCount: sql<number>`CASE WHEN ${payments.customerCouponQuantity} IS NULL THEN 0 ELSE (
      SELECT COUNT(*) FROM payment_session_allocations a WHERE a.payment_id = ${payments.paymentId}) END`,
  }).from(paymentSessionAllocations)
    .innerJoin(payments, eq(payments.paymentId, paymentSessionAllocations.paymentId))
    .leftJoin(paymentOtherDetails, eq(paymentOtherDetails.paymentId, payments.paymentId))
    .where(and(inArray(paymentSessionAllocations.sessionId, ids), eq(payments.status, "APPROVED"))) : [];
  return rows.map(row => ({
    paymentId: row.paymentId, checkoutId: row.checkoutId, sessionId: row.sessionId, applied: Number(row.applied),
    // The original allocation identifies the physical visit. Split legacy vouchers keep their recorded shares.
    couponFace: row.quantity && Number(row.allocationCount) === 1 && row.submitted !== null &&
      Number(row.cashChange) === 0 && isVisitCoupon(row) ? Number(row.submitted) : null,
  }));
}

export async function readVisitSettlement(reader: Pick<typeof db, "select">, balances: ReadonlyMap<number, number>) {
  return settleVisitTenders(balances, await readVisitTenders(reader, [...balances.keys()]));
}
