import { createHash } from "node:crypto";
import { and, asc, eq, inArray, isNull, ne, notInArray, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { auditLogs, checkoutItems, checkouts, customerPrepaidLedger, customers, diningTables, orderItemCancellations, orderItems, orders, paymentMethods, paymentMethodSettings, paymentOtherDetails, paymentSessionAllocations, payments, qrOrders, qrSessionInvites, qrSessions, staff, tableSessionDiscounts, tableSessionMerges, tableSessions } from "@/db/schema";
import { resolveQuantityOverage } from "@/lib/other-payment-cash-change";
import { allocatePaymentAcrossSessions } from "@/lib/table-payment-allocation";
import { summarizeSessionFinancials } from "@/lib/table-session-financials";
import { getCurrentStaff } from "@/lib/auth";
import { getPosLoginMode } from "@/lib/pos-login-mode";
import { captureCardPayment } from "@/lib/payment/card-payment-adapter";
import { createLookupCode } from "@/lib/lookup-code";
import { DailyOpeningRequiredError, ensureDailyOpeningCash } from "@/lib/daily-opening-cash";
import { finishQrOrderAuthorizationForClosedVisits } from "@/lib/qr-table-order-claims";
import { isVisitCoupon, settleVisitTenders, VISIT_COUPON_FINALIZED } from "@/lib/visit-coupon";
import { lockOrderVisits, OrderVisitScopeChanged } from "@/lib/order-visit-lock";
import { readVisitTenders } from "@/lib/visit-coupon-store";
import { checkoutDisplayCustomer } from "@/lib/checkout-display-customer";
import { readPartyGroup } from "@/lib/party-group-store";
import { readSessionPromotionSummary } from "@/lib/promotion-store";

type PaymentCode = "CARD" | "CASH" | "TRANSFER" | "MEAL_TICKET" | "GIFT" | "OTHER";
const paymentCodes = new Set<PaymentCode>(["CARD", "CASH", "TRANSFER", "MEAL_TICKET", "GIFT", "OTHER"]);
const won = (value: number) => Math.max(0, Math.floor(value));
const decimal = (value: number) => won(value).toFixed(2);
const signedDecimal = (value: number) => Math.trunc(value).toFixed(2);

class CheckoutError extends Error { constructor(message: string, readonly status = 409) { super(message); } }

function checkoutErrorCode(error: unknown) {
  const failure = error as { code?: unknown; cause?: { code?: unknown } } | null;
  const code = failure?.cause?.code ?? failure?.code;
  return typeof code === "string" && /^[A-Z0-9_]{1,64}$/.test(code) ? code : "UNEXPECTED";
}

async function ensureSaleLookupCodes(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], checkoutIds: number[]) {
  if (!checkoutIds.length) return;
  const rows = await tx.select({ checkoutId: checkouts.checkoutId, status: checkouts.status, code: checkouts.receiptLookupCode })
    .from(checkouts).where(inArray(checkouts.checkoutId, checkoutIds)).for("update");
  for (const row of rows) {
    if (row.status !== "PAID" || row.code) continue;
    let assigned = false;
    for (let attempt = 0; attempt < 8; attempt++) {
      try {
        await tx.update(checkouts).set({ receiptLookupCode: createLookupCode("SALE") })
          .where(eq(checkouts.checkoutId, row.checkoutId));
        assigned = true;
        break;
      } catch (error) {
        const databaseError = error as { code?: string; cause?: { code?: string } };
        if (databaseError.code !== "ER_DUP_ENTRY" && databaseError.cause?.code !== "ER_DUP_ENTRY") throw error;
      }
    }
    if (!assigned) throw new CheckoutError("판매 조회 코드가 중복되어 결제를 완료하지 못했습니다.", 500);
  }
}

async function closeSessionsAndMerges(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  sessionIds: number[],
  closedByStaffId: number | null,
) {
  if (!sessionIds.length) return;
  const sessionRows = await tx.select({ sessionId: tableSessions.sessionId, tableId: tableSessions.tableId })
    .from(tableSessions).where(inArray(tableSessions.sessionId, sessionIds));
  const tableIds = [...new Set(sessionRows.flatMap(row => row.tableId === null ? [] : [Number(row.tableId)]))];
  // billScope already holds the table and visit locks for this checkout.
  const qrSessionScope = tableIds.length
    ? or(inArray(qrSessions.sessionId, sessionIds), and(isNull(qrSessions.sessionId),
      inArray(qrSessions.tableId, tableIds), eq(qrSessions.status, "ACTIVE")))!
    : inArray(qrSessions.sessionId, sessionIds);
  const relatedQrSessions = await tx.select({ qrSessionId: qrSessions.qrSessionId })
    .from(qrSessions).where(qrSessionScope).for("update");
  const qrSessionIds = relatedQrSessions.map(row => Number(row.qrSessionId));
  if (qrSessionIds.length) {
    const pendingQrOrders = await tx.select({ qrOrderId: qrOrders.qrOrderId }).from(qrOrders)
      .where(and(eq(qrOrders.status, "PENDING"), inArray(qrOrders.qrSessionId, qrSessionIds)));
    if (pendingQrOrders.length) throw new CheckoutError(`미처리 QR 주문 ${pendingQrOrders.length}건을 먼저 승인하거나 거절한 뒤 계산을 완료해 주세요.`, 409);
  }
  await tx.update(tableSessions)
    .set({ status: "CLOSED", closedAt: sql`CURRENT_TIMESTAMP`, closedByStaffId })
    .where(inArray(tableSessions.sessionId, sessionIds));
  await finishQrOrderAuthorizationForClosedVisits(tx, sessionIds, tableIds, qrSessionIds);
  if (qrSessionIds.length) await tx.update(qrSessions).set({ status: "CLOSED", closedAt: sql`CURRENT_TIMESTAMP` })
    .where(and(inArray(qrSessions.qrSessionId, qrSessionIds), eq(qrSessions.status, "ACTIVE")));
  await tx.update(qrSessionInvites).set({ revokedAt: sql`CURRENT_TIMESTAMP` })
    .where(and(inArray(qrSessionInvites.sessionId, sessionIds), isNull(qrSessionInvites.revokedAt)));
  // Keep the merge row for history, but make every edge touching a closed
  // session inactive. Other still-open edges in a larger merge group survive.
  await tx.update(tableSessionMerges)
    .set({ status: "SEPARATED", separatedAt: sql`CURRENT_TIMESTAMP` })
    .where(and(
      eq(tableSessionMerges.status, "ACTIVE"),
      or(
        inArray(tableSessionMerges.sourceSessionId, sessionIds),
        inArray(tableSessionMerges.destinationSessionId, sessionIds),
      ),
    ));
}

async function actor() {
  const current = await getCurrentStaff();
  const shared = await getPosLoginMode() === "SHARED";
  if (!current && !shared) throw new CheckoutError("로그인이 필요합니다.", 401);
  if (current) return current.staffId;
  const [sharedStaff] = await db.select({ staffId: staff.staffId }).from(staff).where(and(eq(staff.staffCode, "000"), eq(staff.isActive, 1))).limit(1);
  return sharedStaff?.staffId ?? null;
}

async function billScope(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], tableId: number, expectedSessionId?: number) {
  const isTakeout = tableId < 0;
  await lockOrderVisits(tx, isTakeout ? { sessionIds: [-tableId] } : { tableIds: [tableId] });
  const [base] = await tx.select({ sessionId: tableSessions.sessionId, groupId: tableSessions.groupId, tableNo: sql<string>`COALESCE(${tableSessions.displayName}, ${diningTables.tableNo})`, customerId: tableSessions.pickupCustomerId, legacyName: tableSessions.pickupName, tableActive: diningTables.isActive })
    .from(tableSessions)
    .leftJoin(diningTables, eq(diningTables.tableId, tableSessions.tableId))
    .where(and(isTakeout ? and(eq(tableSessions.sessionId, -tableId), sql`${tableSessions.sessionKind} <> 'DINE_IN'`) : and(eq(tableSessions.tableId, tableId), eq(tableSessions.sessionKind, "DINE_IN")), eq(tableSessions.status, "OPEN"),
      expectedSessionId === undefined ? undefined : eq(tableSessions.sessionId, expectedSessionId)))
    .limit(1);
  if (!base) throw new CheckoutError("사용 중인 테이블을 선택해 주세요.", 404);
  const groupedSessions = isTakeout || base.groupId === null
    ? [base]
    : await tx.select({ sessionId: tableSessions.sessionId, tableNo: diningTables.tableNo, customerId: tableSessions.pickupCustomerId, legacyName: tableSessions.pickupName, tableActive: diningTables.isActive })
      .from(tableSessions)
      .innerJoin(diningTables, eq(diningTables.tableId, tableSessions.tableId))
      .where(and(eq(tableSessions.status, "OPEN"), eq(tableSessions.groupId, base.groupId)));
  const physicalSessionIds = groupedSessions.map((session) => session.sessionId);
  const merges = physicalSessionIds.length
    ? await tx.select({ sourceSessionId: tableSessionMerges.sourceSessionId })
      .from(tableSessionMerges)
      .where(and(eq(tableSessionMerges.status, "ACTIVE"), inArray(tableSessionMerges.destinationSessionId, physicalSessionIds)))
    : [];
  const openMergeSources = merges.length
    ? await tx.select({ sessionId: tableSessions.sessionId }).from(tableSessions)
      .where(and(eq(tableSessions.status, "OPEN"), inArray(tableSessions.sessionId, merges.map(row => row.sourceSessionId))))
    : [];
  const openMergeSourceIds = new Set(openMergeSources.map(row => row.sessionId));
  const tableNos = groupedSessions
    .map((session) => session.tableNo)
    .sort((a, b) => a.localeCompare(b, "ko", { numeric: true }));
  return {
    baseSessionId: base.sessionId,
    sessionIds: [...new Set([...physicalSessionIds, ...merges.map((row) => row.sourceSessionId).filter(sessionId => openMergeSourceIds.has(sessionId))])],
    isPartyBill: !isTakeout && base.groupId !== null && groupedSessions.length > 1,
    isTakeout,
    groupId: base.groupId,
    displayCustomerSessions: groupedSessions.filter(session => session.tableActive === 1),
    tableNos,
  };
}

async function currentBill(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], tableId: number, expectedSessionId?: number) {
  const scope = await billScope(tx, tableId, expectedSessionId);
  const sessionOrders = await tx.select({ orderId: orders.orderId, sessionId: orders.sessionId, status: orders.status }).from(orders).where(inArray(orders.sessionId, scope.sessionIds)).for("update");
  const orderIds = sessionOrders.filter(order => order.status !== "CANCELLED").map(order => order.orderId);
  const rows = orderIds.length ? await tx.select({ orderItemId: orderItems.orderItemId, orderId: orderItems.orderId, qty: orderItems.qty, unitPrice: orderItems.unitPrice, itemType: orderItems.itemType, status: orderItems.status }).from(orderItems).where(inArray(orderItems.orderId, orderIds)).for("update") : [];
  const itemIds = rows.map(row => row.orderItemId);
  const cancelled = itemIds.length ? await tx.select({ orderItemId: orderItemCancellations.orderItemId, qty: orderItemCancellations.cancelledQty }).from(orderItemCancellations).where(inArray(orderItemCancellations.orderItemId, itemIds)) : [];
  const cancelledByItem = new Map<number, number>(); cancelled.forEach(row => cancelledByItem.set(row.orderItemId, (cancelledByItem.get(row.orderItemId) ?? 0) + row.qty));
  const orderSessionById = new Map(sessionOrders.map(order => [order.orderId, order.sessionId]));
  const items = rows.map(row => ({ ...row, sessionId: orderSessionById.get(row.orderId)!, checkoutUnitPrice: row.itemType === "SERVICE" ? "0.00" : row.unitPrice, effectiveQty: row.status === "CANCELLED" ? 0 : Math.max(0, row.qty - (cancelledByItem.get(row.orderItemId) ?? 0)) })).filter(row => row.effectiveQty > 0);
  const gross = won(items.reduce((sum, row) => sum + row.effectiveQty * Number(row.checkoutUnitPrice), 0));
  const discountRows = scope.sessionIds.length ? await tx.select({ sessionId: tableSessionDiscounts.sessionId, label: tableSessionDiscounts.label, amount: tableSessionDiscounts.discountAmount, type: tableSessionDiscounts.discountType }).from(tableSessionDiscounts).where(inArray(tableSessionDiscounts.sessionId, scope.sessionIds)) : [];
  const discounts = discountRows.map(row => ({ ...row, amount: won(Number(row.amount)) }));
  const promotions: Awaited<ReturnType<typeof readSessionPromotionSummary>>[] = [];
  for (const sessionId of scope.sessionIds) promotions.push(await readSessionPromotionSummary(tx, sessionId));
  const promotionDiscounts = promotions.flatMap(summary => summary.rules
    .filter(rule => rule.discount > 0)
    .map(rule => ({ sessionId: summary.sessionId, label: rule.name, amount: won(rule.discount), type: "PROMOTION" as const })));
  const allDiscounts = [...discounts, ...promotionDiscounts];
  const grossBySessionId = new Map<number, number>();
  items.forEach(item => grossBySessionId.set(item.sessionId, (grossBySessionId.get(item.sessionId) ?? 0) + item.effectiveQty * Number(item.checkoutUnitPrice)));
  const discountBySessionId = new Map<number, number>();
  allDiscounts.forEach(discount => discountBySessionId.set(discount.sessionId, (discountBySessionId.get(discount.sessionId) ?? 0) + discount.amount));
  const financials = summarizeSessionFinancials({ sessionIds: scope.sessionIds, grossBySessionId, discountBySessionId, prepaidBySessionId: new Map() });
  const balanceBySessionId = new Map(scope.sessionIds.map(sessionId => [sessionId, Math.max(0, won((grossBySessionId.get(sessionId) ?? 0) - (discountBySessionId.get(sessionId) ?? 0)))]));
  const tenders = await readVisitTenders(tx, scope.sessionIds);
  const settlement = settleVisitTenders(balanceBySessionId, tenders);
  const billVersion = createHash("sha256").update(JSON.stringify({
    groupId: scope.groupId,
    sessionIds: scope.sessionIds.slice().sort((a, b) => a - b),
    items: items.map(item => [item.orderItemId, item.sessionId, item.effectiveQty, item.checkoutUnitPrice]).sort((a, b) => Number(a[0]) - Number(b[0])),
    discounts: allDiscounts.map(discount => [discount.sessionId, discount.label, discount.type, discount.amount]).sort((a, b) => Number(a[0]) - Number(b[0]) || String(a[1]).localeCompare(String(b[1]))),
    total: financials.total,
    tenders: tenders.map(tender => [tender.paymentId, tender.sessionId, tender.applied, tender.couponFace])
      .sort((a, b) => Number(a[0]) - Number(b[0]) || Number(a[1]) - Number(b[1])),
    coupon: settlement.coupon.face ? {
      state: settlement.coupon, payments: settlement.coupons.map(entry => [entry.paymentId, entry.sessionId, entry.applied]),
    } : undefined,
  })).digest("hex");
  return { ...scope, items, gross, discounts: allDiscounts, discount: won(allDiscounts.reduce((sum, row) => sum + row.amount, 0)), total: financials.total, balanceBySessionId, billVersion, settlement };
}

function billRemaining(bill: Awaited<ReturnType<typeof currentBill>>) {
  return bill.settlement.coupon.face ? bill.settlement.remaining : Math.max(0, bill.total - bill.settlement.paid);
}

async function savePaymentSessionAllocations(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  paymentId: number,
  bill: Awaited<ReturnType<typeof currentBill>>,
  appliedAmount: number,
) {
  const allocations = allocatePaymentAcrossSessions({
    baseSessionId: bill.baseSessionId,
    appliedAmount,
    balanceBySessionId: bill.balanceBySessionId,
    paidBySessionId: bill.settlement.paidBySession,
  });
  if (!allocations.length) throw new CheckoutError("테이블별 결제 금액을 배분할 수 없습니다.", 409);
  await tx.insert(paymentSessionAllocations).values(allocations.map(allocation => ({ paymentId, sessionId: allocation.sessionId, appliedAmount: decimal(allocation.amount) })));
}

async function activeCheckout(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], itemIds: number[]) {
  if (!itemIds.length) return null;
  const rows = await tx.select({ checkoutId: checkouts.checkoutId, status: checkouts.status, paidAmount: checkouts.paidAmount })
    .from(checkoutItems).innerJoin(checkouts, eq(checkoutItems.checkoutId, checkouts.checkoutId))
    .where(inArray(checkoutItems.orderItemId, itemIds)).for("update");
  const candidate = rows.find(row => row.status === "OPEN" || row.status === "PARTIALLY_PAID");
  return candidate ?? null;
}

async function activeCheckoutIds(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], itemIds: number[]) {
  if (!itemIds.length) return [];
  const rows = await tx.select({ checkoutId: checkouts.checkoutId, status: checkouts.status })
    .from(checkoutItems)
    .innerJoin(checkouts, eq(checkoutItems.checkoutId, checkouts.checkoutId))
    .where(inArray(checkoutItems.orderItemId, itemIds))
    .for("update");
  return [...new Set(rows
    // A paid checkout remains editable until COMPLETE closes its table sessions.
    .filter((row) => row.status === "OPEN" || row.status === "PARTIALLY_PAID" || row.status === "PAID")
    .map((row) => row.checkoutId))];
}

async function relatedCheckoutIds(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], bill: Awaited<ReturnType<typeof currentBill>>) {
  if (!bill.isTakeout) {
    const linkedIds = await activeCheckoutIds(tx, bill.items.map(item => item.orderItemId));
    return [...new Set([...linkedIds, ...bill.settlement.checkoutIds])];
  }
  const orderItemRows = await tx.select({ orderItemId: orderItems.orderItemId }).from(orderItems)
    .innerJoin(orders, eq(orders.orderId, orderItems.orderId))
    .where(inArray(orders.sessionId, bill.sessionIds));
  const linkedIds = await activeCheckoutIds(tx, orderItemRows.map(row => row.orderItemId));
  const allocated = await tx.select({ checkoutId: payments.checkoutId, status: checkouts.status })
    .from(paymentSessionAllocations)
    .innerJoin(payments, eq(payments.paymentId, paymentSessionAllocations.paymentId))
    .innerJoin(checkouts, eq(checkouts.checkoutId, payments.checkoutId))
    .where(inArray(paymentSessionAllocations.sessionId, bill.sessionIds));
  return [...new Set([...linkedIds, ...allocated.filter(row => row.status === "OPEN" || row.status === "PARTIALLY_PAID" || row.status === "PAID").map(row => row.checkoutId)])];
}

async function syncCheckoutItems(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], checkoutId: number, bill: Awaited<ReturnType<typeof currentBill>>) {
  const itemSessions = await tx.selectDistinct({ sessionId: orders.sessionId }).from(checkoutItems)
    .innerJoin(orderItems, eq(orderItems.orderItemId, checkoutItems.orderItemId))
    .innerJoin(orders, eq(orders.orderId, orderItems.orderId)).where(eq(checkoutItems.checkoutId, checkoutId));
  const allocatedSessions = await tx.selectDistinct({ sessionId: paymentSessionAllocations.sessionId }).from(paymentSessionAllocations)
    .innerJoin(payments, eq(payments.paymentId, paymentSessionAllocations.paymentId))
    .where(eq(payments.checkoutId, checkoutId));
  const sessionScope = new Set([...itemSessions, ...allocatedSessions].map(row => row.sessionId));
  const scopedItems = bill.items.filter(item => !sessionScope.size || sessionScope.has(item.sessionId));
  const currentItems = new Map(scopedItems.map(item => [item.orderItemId, item]));
  const existing = await tx.select({ id: checkoutItems.checkoutItemId, orderItemId: checkoutItems.orderItemId })
    .from(checkoutItems).where(eq(checkoutItems.checkoutId, checkoutId)).for("update");
  for (const row of existing) {
    const item = currentItems.get(row.orderItemId);
    if (!item) {
      await tx.delete(checkoutItems).where(eq(checkoutItems.checkoutItemId, row.id));
      continue;
    }
    await tx.update(checkoutItems).set({ qty: item.effectiveQty, unitPrice: item.checkoutUnitPrice,
      amount: decimal(item.effectiveQty * Number(item.checkoutUnitPrice)), discountAmount: "0.00" })
      .where(eq(checkoutItems.checkoutItemId, row.id));
    currentItems.delete(row.orderItemId);
  }
  if (currentItems.size) await tx.insert(checkoutItems).values([...currentItems.values()].map(item => ({
    checkoutId, orderItemId: item.orderItemId, qty: item.effectiveQty, unitPrice: item.checkoutUnitPrice,
    amount: decimal(item.effectiveQty * Number(item.checkoutUnitPrice)), discountAmount: "0.00",
  })));
}

async function ensureCheckoutScope(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], checkoutId: number, sessionIds: number[]) {
  const [outside] = await tx.select({ sessionId: paymentSessionAllocations.sessionId })
    .from(paymentSessionAllocations).innerJoin(payments, eq(payments.paymentId, paymentSessionAllocations.paymentId))
    .where(and(eq(payments.checkoutId, checkoutId), eq(payments.status, "APPROVED"),
      notInArray(paymentSessionAllocations.sessionId, sessionIds))).limit(1);
  const [outsideItem] = await tx.select({ id: checkoutItems.checkoutItemId }).from(checkoutItems)
    .innerJoin(orderItems, eq(orderItems.orderItemId, checkoutItems.orderItemId))
    .innerJoin(orders, eq(orders.orderId, orderItems.orderId))
    .where(and(eq(checkoutItems.checkoutId, checkoutId), notInArray(orders.sessionId, sessionIds))).limit(1);
  if (outside || outsideItem) throw new CheckoutError("다른 회차에 배분된 결제가 있습니다. 함께 정산할 회차를 확인해 주세요.");
}

async function finalizeVisitCoupons(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], bill: Awaited<ReturnType<typeof currentBill>>, staffId: number | null) {
  const { coupons, checkoutIds, coupon, paid } = bill.settlement;
  if (checkoutIds.length !== 1) {
    throw new CheckoutError("여러 판매 거래에 결제가 나뉘어 있습니다. 결제 내역을 확인한 뒤 정산해 주세요.");
  }
  const checkoutId = checkoutIds[0];
  await ensureCheckoutScope(tx, checkoutId, bill.sessionIds);
  for (const entry of coupons) {
    await tx.update(payments).set({ appliedAmount: decimal(entry.applied) }).where(eq(payments.paymentId, entry.paymentId));
    await tx.update(paymentSessionAllocations).set({ appliedAmount: decimal(entry.applied) })
      .where(and(eq(paymentSessionAllocations.paymentId, entry.paymentId), eq(paymentSessionAllocations.sessionId, entry.sessionId)));
    await tx.insert(auditLogs).values({ staffId, actionType: VISIT_COUPON_FINALIZED, entityType: "PAYMENT", entityId: entry.paymentId,
      description: JSON.stringify({ sessionId: entry.sessionId, face: entry.face, applied: entry.applied, forfeited: entry.unused }) });
  }
  await syncCheckoutItems(tx, checkoutId, bill);
  await tx.update(checkouts).set({ subtotalAmount: decimal(bill.gross), discountAmount: decimal(bill.discount),
    totalAmount: decimal(bill.total), paidAmount: decimal(paid), status: "PAID", completedAt: sql`CURRENT_TIMESTAMP` })
    .where(eq(checkouts.checkoutId, checkoutId));
  return { checkoutId, forfeited: coupon.unused };
}

async function paymentStateForCheckouts(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], checkoutIds: number[]) {
  if (!checkoutIds.length) return [];
  const rows = await tx.select({ paymentId: payments.paymentId, amount: payments.amount, appliedAmount: payments.appliedAmount, customerId: payments.customerId, customerName: customers.name, customerAutoCompletePayment: customers.autoCompletePayment, customerCouponCustomerNameSnapshot: payments.customerCouponCustomerNameSnapshot, methodCode: paymentMethods.methodCode, methodName: paymentMethods.methodName, methodNameSnapshot: paymentOtherDetails.methodNameSnapshot, quantity: paymentOtherDetails.quantity, customerCouponQuantity: payments.customerCouponQuantity, customerCouponUnitAmountSnapshot: payments.customerCouponUnitAmountSnapshot, otherSubmittedAmount: paymentOtherDetails.submittedAmount, otherChangeAmount: paymentOtherDetails.cashChangeAmount, accountInfoEnabled: paymentMethodSettings.accountInfoEnabled, autoCompleteEnabled: paymentMethodSettings.autoCompleteEnabled, paidAt: payments.paidAt, approvalNo: payments.approvalNo, note: payments.note })
    .from(payments)
    .innerJoin(paymentMethods, eq(payments.paymentMethodId, paymentMethods.paymentMethodId))
    .leftJoin(customers, eq(payments.customerId, customers.customerId))
    .leftJoin(paymentOtherDetails, eq(payments.paymentId, paymentOtherDetails.paymentId))
    .leftJoin(paymentMethodSettings, eq(paymentMethodSettings.paymentMethodId, paymentMethods.paymentMethodId))
    .where(and(inArray(payments.checkoutId, checkoutIds), eq(payments.status, "APPROVED")))
    .orderBy(asc(payments.paymentId));
  const ledgerRows = rows.length
    ? await tx.select({ paymentId: customerPrepaidLedger.paymentId, amount: customerPrepaidLedger.amount }).from(customerPrepaidLedger).where(inArray(customerPrepaidLedger.paymentId, rows.map(row => row.paymentId)))
    : [];
  const prepaidByPayment = new Map<number, number>();
  ledgerRows.forEach(row => {
    if (row.paymentId !== null) prepaidByPayment.set(row.paymentId, (prepaidByPayment.get(row.paymentId) ?? 0) + Number(row.amount));
  });
  const customerIds = [...new Set(rows.flatMap(row => row.customerId === null ? [] : [row.customerId]))];
  const customerLedgerRows = customerIds.length
    ? await tx.select({ ledgerId: customerPrepaidLedger.ledgerId, customerId: customerPrepaidLedger.customerId, paymentId: customerPrepaidLedger.paymentId, amount: customerPrepaidLedger.amount })
      .from(customerPrepaidLedger)
      .where(inArray(customerPrepaidLedger.customerId, customerIds))
      .orderBy(asc(customerPrepaidLedger.ledgerId))
    : [];
  const customerBalance = new Map<number, number>();
  const balanceAfterPayment = new Map<number, number>();
  for (const ledgerRow of customerLedgerRows) {
    const nextBalance = (customerBalance.get(ledgerRow.customerId) ?? 0) + Number(ledgerRow.amount);
    customerBalance.set(ledgerRow.customerId, nextBalance);
    if (ledgerRow.paymentId !== null) balanceAfterPayment.set(ledgerRow.paymentId, nextBalance);
  }
  return rows.map(row => {
    const amount = won(Number(row.amount));
    const cashReceipt = row.methodCode === "CASH"
      ? row.note?.match(/^현금 수령 (\d+)원 \/ 거스름돈 (\d+)원$/)
      : null;
    return {
      ...row,
      customerName: row.customerName ?? row.customerCouponCustomerNameSnapshot,
      customerBalanceAfterPayment: balanceAfterPayment.get(row.paymentId) ?? null,
      methodName: row.methodNameSnapshot ?? row.methodName,
      autoCompleteEnabled: row.methodCode === "CUSTOMER_PAYMENT"
        ? row.customerAutoCompletePayment === 1
        : row.autoCompleteEnabled === null || row.autoCompleteEnabled === 1,
      amount,
      appliedAmount: won(Number(row.appliedAmount)),
      prepaidCreditAmount: won(prepaidByPayment.get(row.paymentId) ?? 0),
      receivedAmount: cashReceipt ? won(Number(cashReceipt[1])) : won(Number(row.otherSubmittedAmount ?? amount)),
      changeAmount: cashReceipt ? won(Number(cashReceipt[2])) : won(Number(row.otherChangeAmount ?? 0)),
      paidAt: row.paidAt.toISOString(),
    };
  });
}

async function paymentState(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], checkoutId: number) {
  return paymentStateForCheckouts(tx, [checkoutId]);
}

async function financialSnapshot(tableId: number, expectedSessionId?: number) {
  return db.transaction(async tx => {
    const bill = await currentBill(tx, tableId, expectedSessionId);
    const checkoutIds = await relatedCheckoutIds(tx, bill);
    const { paid, coupon, coupons } = bill.settlement;
    const checkoutRows = checkoutIds.length
      ? await tx.select({ status: checkouts.status }).from(checkouts).where(inArray(checkouts.checkoutId, checkoutIds))
      : [];
    const prepaidRows = checkoutIds.length
      ? await tx.select({ total: sql<string>`COALESCE(SUM(${customerPrepaidLedger.amount}), 0)` }).from(customerPrepaidLedger).innerJoin(payments, eq(payments.paymentId, customerPrepaidLedger.paymentId)).where(inArray(payments.checkoutId, checkoutIds))
      : [];
    const appliedById = new Map(coupons.map(entry => [entry.paymentId, entry.applied]));
    const history = (await paymentStateForCheckouts(tx, checkoutIds)).map(payment =>
      ({ ...payment, appliedAmount: appliedById.get(payment.paymentId) ?? payment.appliedAmount }));
    const couponReview = coupon.face > 0 && (coupon.reviewAmount > 0 || bill.settlement.overpaid > 0 || bill.settlement.checkoutIds.length !== 1);
    const remaining = billRemaining(bill);
    return { bill, checkoutIds, checkoutId: checkoutIds[0] ?? null, paid, coupon, couponReview, history,
      prepaidCredit: won(Number(prepaidRows[0]?.total ?? 0)), remaining,
      settled: coupon.face ? !couponReview && remaining === 0 : checkoutRows.length > 0 && checkoutRows.every(row => row.status === "PAID") && paid >= bill.total };
  }, { isolationLevel: "read committed" });
}

async function checkoutCustomerInfo(bill: Awaited<ReturnType<typeof currentBill>>) {
  const groupId = bill.groupId;
  const partySessionIds = bill.displayCustomerSessions.map(session => session.sessionId);
  try {
    const group = bill.isPartyBill && groupId !== null && partySessionIds.length >= 2
      ? await readPartyGroup(db, groupId) : null;
    const activeGroup = group?.status === "ACTIVE" && group.hasCustomerColumn ? group : null;
    const displayCustomer = checkoutDisplayCustomer(bill.displayCustomerSessions, bill.isPartyBill, activeGroup?.customerId);
    const [customer] = displayCustomer?.customerId === undefined ? [] : await db.select({ name: customers.name })
      .from(customers).where(eq(customers.customerId, displayCustomer.customerId)).limit(1);
    const displayCustomerName = (customer?.name ?? displayCustomer?.name)?.trim() || null;
    const party = activeGroup && groupId !== null ? {
      groupId, sessionIds: partySessionIds, customerId: activeGroup.customerId,
      customerName: activeGroup.customerId === null ? null : displayCustomerName,
    } : null;
    return { party, displayCustomerName };
  } catch (error) {
    console.warn("[/api/checkouts] customer display unavailable", { code: checkoutErrorCode(error), party: bill.isPartyBill });
    return { party: null, displayCustomerName: null };
  }
}

async function snapshot(tableId: number, expectedSessionId?: number) {
  for (let attempt = 0; ; attempt++) {
    try {
      const state = await financialSnapshot(tableId, expectedSessionId);
      return { ...state, ...await checkoutCustomerInfo(state.bill) };
    } catch (error) {
      if (attempt >= 2 || checkoutErrorCode(error) !== "ER_LOCK_DEADLOCK") throw error;
      // Entry from opposite ends of an active party can deadlock on its visit locks.
      await new Promise(resolve => setTimeout(resolve, 25 * (attempt + 1)));
    }
  }
}

function expectedCheckoutSession(value: unknown) {
  if (value === null || value === undefined) return undefined;
  const id = typeof value === "string" || typeof value === "number" ? Number(value) : NaN;
  if (!Number.isSafeInteger(id) || id <= 0)
    throw new CheckoutError("테이블 이용 회차를 확인해 주세요.", 400);
  return id;
}

export async function GET(request: Request) {
  let phase = "authorization";
  try {
    await actor();
    const url = new URL(request.url);
    const sessionId = url.searchParams.get("sessionId");
    const tableId = sessionId === null ? Number(url.searchParams.get("tableId")) : -Number(sessionId);
    if (!Number.isSafeInteger(tableId) || tableId === 0 || (sessionId !== null && Number(sessionId) <= 0)) throw new CheckoutError("주문을 확인해 주세요.", 400);
    phase = "bill and payment history";
    const state = await snapshot(tableId, expectedCheckoutSession(url.searchParams.get("expectedSessionId")));
    phase = "payment methods";
    const methods = await db.select({ code: paymentMethods.methodCode, name: paymentMethods.methodName, type: paymentMethods.methodType }).from(paymentMethods).where(eq(paymentMethods.isActive, 1));
    return Response.json({ success: true, gross: state.bill.gross, discounts: state.bill.discounts, total: state.bill.total, billVersion: state.bill.billVersion, paid: state.paid, remaining: state.remaining, coupon: state.coupon, couponReview: state.couponReview, prepaidCredit: state.prepaidCredit, checkoutId: state.checkoutId, checkoutIds: state.checkoutIds, settled: state.settled, payments: state.history, methods, displayCustomerName: state.displayCustomerName, party: state.party, isPartyBill: state.bill.isPartyBill, tableNos: state.bill.tableNos, sessionIds: state.bill.sessionIds }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof OrderVisitScopeChanged) return Response.json({ success: false, message: error.message }, { status: 409 });
    if (error instanceof CheckoutError) return Response.json({ success: false, message: error.message }, { status: error.status });
    console.error("[GET /api/checkouts] lookup failed", { phase, code: checkoutErrorCode(error) });
    return Response.json({ success: false, code: "CHECKOUT_STATE_UNAVAILABLE", message: "결제 정보를 불러올 수 없습니다." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  let requestPhase = "authorization";
  try {
    const processedByStaffId = await actor();
    requestPhase = "request parsing";
    const body = await request.json() as { tableId?: unknown; sessionId?: unknown; expectedSessionId?: unknown; action?: unknown; amount?: unknown; methodCode?: unknown; roundUnit?: unknown; otherLabel?: unknown; paymentId?: unknown; paymentMethodId?: unknown; inputValue?: unknown; quantityMode?: unknown; customerId?: unknown; prepaidOverpaymentConfirmed?: unknown; requestKey?: unknown; couponQuantity?: unknown; expectedBillVersion?: unknown };
    const tableId = body.sessionId === undefined ? Number(body.tableId) : -Number(body.sessionId);
    if (!Number.isSafeInteger(tableId) || tableId === 0 || (body.sessionId !== undefined && Number(body.sessionId) <= 0)) throw new CheckoutError("주문을 확인해 주세요.", 400);
    const expectedSessionId = expectedCheckoutSession(body.expectedSessionId);
    const action = body.action;
    const result = await db.transaction(async tx => {
      if (action === "PAY" || action === "PAY_OTHER" || action === "PAY_CUSTOMER" || action === "COMPLETE")
        await ensureDailyOpeningCash(tx);
      requestPhase = "load bill";
      const bill = await currentBill(tx, tableId, expectedSessionId);
      if (["PAY", "PAY_OTHER", "PAY_CUSTOMER", "COMPLETE", "ROUND"].includes(String(action)) && body.expectedBillVersion !== bill.billVersion) {
        throw new CheckoutError("주문 내용 또는 결제 대상 금액이 변경되었습니다. 결제는 진행하지 않았습니다. 결제창을 닫고 최신 주문내역을 확인해 주세요.", 409);
      }
      const beforeDiscount = bill.total;
      if (action === "ROUND") {
        const unit = Number(body.roundUnit);
        if (unit !== 100 && unit !== 1000) throw new CheckoutError("절사 단위를 확인해 주세요.", 400);
        const amount = beforeDiscount % unit;
        if (!amount) throw new CheckoutError("적용할 절사 할인 금액이 없습니다.", 400);
        await tx.insert(tableSessionDiscounts).values({ sessionId: bill.baseSessionId, discountType: "AMOUNT", label: unit === 1000 ? "천원 단위 절사" : "백원 단위 절사", discountAmount: decimal(amount), discountRate: null, appliedByStaffId: processedByStaffId });
        const checkout = await activeCheckout(tx, bill.items.map(item => item.orderItemId));
        if (checkout) await tx.update(checkouts).set({ subtotalAmount: decimal(bill.gross), discountAmount: decimal(bill.discount + amount), totalAmount: decimal(beforeDiscount - amount) }).where(eq(checkouts.checkoutId, checkout.checkoutId));
        return { completed: false, change: 0, tableId };
      }
      if (action === "COMPLETE") {
        let checkoutIds = await relatedCheckoutIds(tx, bill);
        const { paid, coupon } = bill.settlement;
        const total = bill.total;
        const overpaid = coupon.face ? bill.settlement.overpaid : won(paid - total);
        if (overpaid > 0) throw new CheckoutError(`결제금액보다 ${overpaid.toLocaleString("ko-KR")}원이 초과되었습니다. 기존 결제를 취소한 후 다시 결제해주세요.`, 409);
        if (coupon.reviewAmount > 0) throw new CheckoutError("주문 변경으로 쿠폰 등록 후 추가 결제한 금액을 확인해야 합니다. 결제 취소 또는 환불을 확인해 주세요.");
        if (billRemaining(bill) > 0) throw new CheckoutError("받을금액이 남아 있어 결제를 완료할 수 없습니다.");
        let forfeited = 0;
        if (coupon.face) {
          const finalized = await finalizeVisitCoupons(tx, bill, processedByStaffId);
          checkoutIds = [finalized.checkoutId];
          forfeited = finalized.forfeited;
        } else if (checkoutIds.length) {
          for (const checkoutId of checkoutIds) {
            await ensureCheckoutScope(tx, checkoutId, bill.sessionIds);
            await syncCheckoutItems(tx, checkoutId, bill);
          }
          const totals = checkoutIds.length === 1 ? { subtotalAmount: decimal(bill.gross),
            discountAmount: decimal(bill.discount), totalAmount: decimal(total), paidAmount: decimal(paid) } : {};
          await tx.update(checkouts).set({ ...totals, status: "PAID", completedAt: sql`CURRENT_TIMESTAMP` }).where(inArray(checkouts.checkoutId, checkoutIds));
        }
        if (checkoutIds.length) {
          requestPhase = "assign receipt lookup codes on completion";
          await ensureSaleLookupCodes(tx, checkoutIds);
        }
        const orderIds = await tx.select({ orderId: orders.orderId }).from(orders)
          .where(and(inArray(orders.sessionId, bill.sessionIds), coupon.face ? ne(orders.status, "CANCELLED") : undefined));
        if (orderIds.length) await tx.update(orders).set({ status: "COMPLETED" }).where(inArray(orders.orderId, orderIds.map(order => order.orderId)));
        await closeSessionsAndMerges(tx, bill.sessionIds, processedByStaffId);
        return { completed: true, change: 0, tendered: 0, applied: 0, forfeited, tableId, completedCheckoutIds: checkoutIds, completedPayments: await paymentStateForCheckouts(tx, checkoutIds) };
      }
      if (action === "CANCEL_PAYMENT") {
        const paymentId = Number(body.paymentId);
        if (!Number.isInteger(paymentId) || paymentId <= 0) throw new CheckoutError("취소할 결제 건을 확인해 주세요.", 400);
        const checkoutIds = await relatedCheckoutIds(tx, bill);
        if (!checkoutIds.length) throw new CheckoutError("결제 정보가 변경되었습니다. 다시 확인해 주세요.", 409);
        const [target] = await tx.select({ paymentId: payments.paymentId, checkoutId: payments.checkoutId, customerId: payments.customerId, status: payments.status })
          .from(payments)
          .where(and(eq(payments.paymentId, paymentId), inArray(payments.checkoutId, checkoutIds)))
          .for("update")
          .limit(1);
        if (!target || target.status !== "APPROVED") throw new CheckoutError("이미 취소되었거나 변경된 결제입니다.", 409);
        if (target.customerId !== null) await tx.select({ customerId: customers.customerId })
          .from(customers).where(eq(customers.customerId, target.customerId)).for("update").limit(1);
        const credits = await tx.select({ ledgerId: customerPrepaidLedger.ledgerId, customerId: customerPrepaidLedger.customerId, amount: customerPrepaidLedger.amount, entryType: customerPrepaidLedger.entryType, memo: customerPrepaidLedger.memo })
          .from(customerPrepaidLedger)
          .where(and(eq(customerPrepaidLedger.paymentId, paymentId), inArray(customerPrepaidLedger.entryType, ["CARD_OVERPAYMENT", "PAYMENT_OVERPAYMENT", "CUSTOMER_PAYMENT"])))
          .for("update");
        for (const credit of credits) {
          const [reversal] = await tx.select({ ledgerId: customerPrepaidLedger.ledgerId })
            .from(customerPrepaidLedger).where(eq(customerPrepaidLedger.reversesLedgerId, credit.ledgerId)).limit(1);
          if (!reversal) await tx.insert(customerPrepaidLedger).values({
            customerId: credit.customerId,
            paymentId,
            entryType: credit.entryType === "CARD_OVERPAYMENT" ? "CARD_OVERPAYMENT_REVERSAL" : credit.entryType === "CUSTOMER_PAYMENT" ? "CUSTOMER_PAYMENT_REVERSAL" : "PAYMENT_OVERPAYMENT_REVERSAL",
            amount: signedDecimal(-Number(credit.amount)),
            memo: credit.entryType === "CUSTOMER_PAYMENT" ? credit.memo : null,
            reversesLedgerId: credit.ledgerId,
            createdByStaffId: processedByStaffId,
          });
        }
        await tx.update(payments)
          .set({ status: "CANCELLED", cancelledAt: sql`CURRENT_TIMESTAMP` })
          .where(and(eq(payments.paymentId, paymentId), eq(payments.status, "APPROVED")));
        const checkoutPaid = won((await paymentState(tx, target.checkoutId)).reduce((sum, row) => sum + row.appliedAmount, 0));
        await tx.update(checkouts)
          .set({ paidAmount: decimal(checkoutPaid), status: checkoutPaid > 0 ? "PARTIALLY_PAID" : "OPEN", completedAt: null })
          .where(eq(checkouts.checkoutId, target.checkoutId));
        return { completed: false, change: 0, tendered: 0, applied: 0, tableId };
      }
      if (action === "PAY_CUSTOMER") {
        requestPhase = "validate customer payment";
        const customerId = Number(body.customerId);
        const amount = Number(body.amount);
        const couponQuantity = body.couponQuantity === undefined || body.couponQuantity === null ? null : Number(body.couponQuantity);
        const requestKey = body.requestKey;
        if (!Number.isSafeInteger(customerId) || customerId <= 0 ||
          !Number.isSafeInteger(amount) || amount <= 0 || amount > 999999999999 ||
          (couponQuantity !== null && (!Number.isSafeInteger(couponQuantity) || couponQuantity <= 0 || couponQuantity > 9999)) ||
          typeof requestKey !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestKey)) {
          throw new CheckoutError("고객결제 요청을 확인해 주세요.", 400);
        }
        const [customer] = await tx.select({ customerId: customers.customerId, name: customers.name, autoCompletePayment: customers.autoCompletePayment, autoPrintSignReceipt: customers.autoPrintSignReceipt, usesFixedCoupon: customers.usesFixedCoupon, fixedCouponAmount: customers.fixedCouponAmount, fixedCouponBalancePolicy: customers.fixedCouponBalancePolicy, fixedCouponCashChangeEnabled: customers.fixedCouponCashChangeEnabled, fixedCouponCashChangeMinPercent: customers.fixedCouponCashChangeMinPercent })
          .from(customers)
          .where(and(eq(customers.customerId, customerId), eq(customers.isActive, 1), eq(customers.isPaymentManaged, 1)))
          .for("update").limit(1);
        if (!customer) throw new CheckoutError("결제관리 사용 중인 고객을 선택해 주세요.", 409);
        const [existingRequest] = await tx.select({ ledgerId: customerPrepaidLedger.ledgerId })
          .from(customerPrepaidLedger).where(eq(customerPrepaidLedger.requestKey, requestKey)).limit(1);
        if (existingRequest) throw new CheckoutError("이미 처리된 고객결제입니다. 결제내역을 확인해 주세요.", 409);
        const checkout = await activeCheckout(tx, bill.items.map(item => item.orderItemId));
        const checkoutIds = await activeCheckoutIds(tx, bill.items.map(item => item.orderItemId));
        const { paid } = bill.settlement;
        const total = bill.total;
        const remaining = billRemaining(bill);
        if (!remaining) throw new CheckoutError("이미 결제가 완료되었습니다.");
        if (couponQuantity === null && amount > remaining) throw new CheckoutError("고객결제 금액이 받을금액보다 많습니다.", 409);
        const couponUnitAmount = couponQuantity === null ? null : Number(customer.fixedCouponAmount ?? 0);
        if (couponQuantity !== null && (customer.usesFixedCoupon !== 1 || !couponUnitAmount || !Number.isSafeInteger(couponUnitAmount) || couponUnitAmount <= 0 || amount !== couponQuantity * couponUnitAmount))
          throw new CheckoutError("고객의 정액쿠폰 설정과 결제금액이 일치하지 않습니다. 다시 선택해 주세요.", 409);
        const couponTendered = couponQuantity === null ? amount : couponQuantity * couponUnitAmount!;
        const carryCoupon = couponQuantity !== null && isVisitCoupon({
          balancePolicy: customer.fixedCouponBalancePolicy, cashChangeEnabled: customer.fixedCouponCashChangeEnabled,
        });
        const visitRemaining = Math.max(0, (bill.balanceBySessionId.get(bill.baseSessionId) ?? 0) -
          (bill.settlement.paidBySession.get(bill.baseSessionId) ?? 0));
        if (carryCoupon && !visitRemaining) throw new CheckoutError("선택한 테이블 회차에 받을금액이 없습니다.");
        const couponApplied = Math.min(couponTendered, carryCoupon ? visitRemaining : remaining);
        const couponOverage = couponQuantity === null || carryCoupon ? { cashChange: 0, forfeited: 0, error: null } : resolveQuantityOverage({
          tenderedAmount: couponTendered,
          appliedAmount: couponApplied,
          balancePolicy: customer.fixedCouponBalancePolicy,
          cashChangeEnabled: customer.fixedCouponCashChangeEnabled,
          cashChangeMinPercent: customer.fixedCouponCashChangeMinPercent,
          customerId,
        });
        if (couponOverage.error === "THRESHOLD_MISSING") throw new CheckoutError("현금 거스름 기준 설정을 확인해 주세요.", 409);
        if (couponOverage.error === "THRESHOLD_NOT_MET") throw new CheckoutError(`${customer.fixedCouponCashChangeMinPercent}% 이상 사용 시 현금 거스름 가능`, 409);
        if (couponOverage.error === "CHANGE_DISABLED") throw new CheckoutError("이 쿠폰은 잔액 현금반환이 설정되어 있지 않습니다.", 409);
        const couponLedgerDebit = carryCoupon || couponOverage.forfeited > 0 ? couponTendered : couponApplied;
        const [method] = await tx.select({ id: paymentMethods.paymentMethodId })
          .from(paymentMethods).where(and(eq(paymentMethods.methodCode, "CUSTOMER_PAYMENT"), eq(paymentMethods.isActive, 1))).limit(1);
        if (!method) throw new CheckoutError("고객결제 수단이 설정되지 않았습니다.", 409);

        requestPhase = "create customer checkout";
        const deferCompletion = carryCoupon || bill.settlement.coupon.face > 0;
        if (deferCompletion && bill.settlement.checkoutIds.length > 1)
          throw new CheckoutError("여러 판매 거래에 결제가 나뉘어 있습니다. 결제 내역을 확인한 뒤 정산해 주세요.");
        let checkoutId = bill.settlement.checkoutIds.length === 1 ? bill.settlement.checkoutIds[0] : checkout?.checkoutId;
        if (checkoutId) await ensureCheckoutScope(tx, checkoutId, bill.sessionIds);
        const checkoutPaid = checkoutId ? won((await paymentState(tx, checkoutId)).reduce((sum, row) => sum + row.appliedAmount, 0)) : 0;
        if (!checkoutId) {
          const [created] = await tx.insert(checkouts).values({ subtotalAmount: decimal(bill.gross), discountAmount: decimal(bill.discount), totalAmount: decimal(total), paidAmount: "0.00", status: "OPEN", createdByStaffId: processedByStaffId }).$returningId();
          checkoutId = created.checkoutId;
        }
        await syncCheckoutItems(tx, checkoutId!, bill);
        const tableDescription = bill.isTakeout ? bill.tableNos[0] : bill.tableNos.length === 1 ? `${bill.tableNos[0]}번 테이블 식사` : `${bill.tableNos.join(", ")}번 테이블 식사`;
        requestPhase = "insert customer payment and ledger";
        const couponMemo = couponQuantity === null ? "" : ` · 정액쿠폰 ${couponQuantity}장`;
        const [createdPayment] = await tx.insert(payments).values({ checkoutId, paymentMethodId: method.id, amount: decimal(couponQuantity === null ? amount : couponTendered), appliedAmount: decimal(couponApplied), customerId, customerCouponCustomerNameSnapshot: couponQuantity === null ? null : customer.name, customerCouponQuantity: couponQuantity, customerCouponUnitAmountSnapshot: couponUnitAmount === null ? null : decimal(couponUnitAmount), status: "APPROVED", processedByStaffId, note: tableDescription }).$returningId();
        if (carryCoupon) await tx.insert(paymentSessionAllocations).values({
          paymentId: createdPayment.paymentId, sessionId: bill.baseSessionId, appliedAmount: decimal(couponApplied),
        });
        else await savePaymentSessionAllocations(tx, createdPayment.paymentId, bill, couponApplied);
        if (couponQuantity !== null) await tx.insert(paymentOtherDetails).values({
          paymentId: createdPayment.paymentId,
          methodNameSnapshot: `${customer.name} 정액쿠폰`,
          inputTypeSnapshot: "QUANTITY",
          quantity: couponQuantity,
          unitAmountSnapshot: decimal(couponUnitAmount!),
          submittedAmount: decimal(couponTendered),
          appliedAmount: decimal(couponApplied),
          balancePolicySnapshot: couponOverage.cashChange > 0 ? "CASH_CHANGE" : customer.fixedCouponBalancePolicy,
          cashChangeEnabledSnapshot: customer.fixedCouponCashChangeEnabled,
          cashChangeMinPercentSnapshot: customer.fixedCouponCashChangeEnabled === 1 ? customer.fixedCouponCashChangeMinPercent : null,
          cashChangeAmount: decimal(couponOverage.cashChange),
          // The existing detail CHECK stores the submitted-versus-applied difference.
          // For visit coupons it is a registration snapshot, with forfeiture finalized separately.
          forfeitedAmount: decimal(carryCoupon ? couponTendered - couponApplied : couponOverage.forfeited),
        });
        await tx.insert(customerPrepaidLedger).values({ customerId, paymentId: createdPayment.paymentId, entryType: "CUSTOMER_PAYMENT", amount: signedDecimal(-couponLedgerDebit), memo: `${tableDescription}${couponMemo}`, requestKey, createdByStaffId: processedByStaffId });
        const nextPaid = checkoutPaid + couponApplied;
        const completed = !deferCompletion && paid + couponApplied >= total;
        requestPhase = "update customer checkout status";
        await tx.update(checkouts).set({ subtotalAmount: decimal(bill.gross), discountAmount: decimal(bill.discount), totalAmount: decimal(total), paidAmount: decimal(nextPaid), status: completed ? "PAID" : "PARTIALLY_PAID", completedAt: completed ? sql`CURRENT_TIMESTAMP` : null }).where(eq(checkouts.checkoutId, checkoutId));
        if (completed) {
          if (checkoutIds.length > 1) await tx.update(checkouts).set({ status: "PAID", completedAt: sql`CURRENT_TIMESTAMP` }).where(inArray(checkouts.checkoutId, checkoutIds));
        }
        const completedCheckoutIds = completed ? [...new Set([...checkoutIds, checkoutId])] : [];
        if (completed) {
          requestPhase = "assign customer sale lookup codes";
          await ensureSaleLookupCodes(tx, completedCheckoutIds);
        }
        return { completed, change: couponOverage.cashChange, forfeited: couponOverage.forfeited, tendered: couponTendered, applied: couponApplied, tableId, completedCheckoutIds, completedPayments: completed ? await paymentStateForCheckouts(tx, completedCheckoutIds) : [], autoCompleteEnabled: customer.autoCompletePayment === 1, customerPaymentId: couponQuantity === null ? createdPayment.paymentId : null, autoPrintSignReceipt: customer.autoPrintSignReceipt === 1 };
      }
      const isOther = action === "PAY_OTHER";
      requestPhase = isOther ? "load configured other payment method" : "load payment method";
      if (!isOther && (action !== "PAY" || typeof body.methodCode !== "string" || !paymentCodes.has(body.methodCode as PaymentCode))) throw new CheckoutError("결제 요청을 확인해 주세요.", 400);
      const methodCode = body.methodCode as PaymentCode;
      if (!isOther && methodCode !== "CARD" && methodCode !== "CASH") throw new CheckoutError("기타결제창에서 결제수단을 선택해 주세요.", 400);
      const otherMethodId = Number(body.paymentMethodId);
      const inputValue = Number(body.inputValue);
      if (isOther && (!Number.isSafeInteger(otherMethodId) || otherMethodId <= 0 || !Number.isSafeInteger(inputValue) || inputValue <= 0)) throw new CheckoutError("기타결제 입력값을 확인해 주세요.", 400);
      const [configured] = isOther ? await tx.select({ id: paymentMethods.paymentMethodId, type: paymentMethods.methodType, name: paymentMethods.methodName, inputType: paymentMethodSettings.inputType, unitAmount: paymentMethodSettings.unitAmount, balancePolicy: paymentMethodSettings.balancePolicy, cashChangeEnabled: paymentMethodSettings.cashChangeEnabled, cashChangeMinPercent: paymentMethodSettings.cashChangeMinPercent, accountInfoEnabled: paymentMethodSettings.accountInfoEnabled, accountInfoPrintEnabled: paymentMethodSettings.accountInfoPrintEnabled, autoCompleteEnabled: paymentMethodSettings.autoCompleteEnabled })
        .from(paymentMethods).innerJoin(paymentMethodSettings, eq(paymentMethods.paymentMethodId, paymentMethodSettings.paymentMethodId))
        .where(and(eq(paymentMethods.paymentMethodId, otherMethodId), eq(paymentMethods.isActive, 1),
          sql`${paymentMethods.methodCode} NOT IN ('CARD','CASH')`,
          sql`(${paymentMethodSettings.validityEnabled} = 0 OR (${paymentMethodSettings.validFrom} <= CURRENT_DATE() AND ${paymentMethodSettings.validUntil} >= CURRENT_DATE()))`))
        .for("update").limit(1) : [];
      const [legacy] = !isOther ? await tx.select({ id: paymentMethods.paymentMethodId, type: paymentMethods.methodType, name: paymentMethods.methodName }).from(paymentMethods).where(and(eq(paymentMethods.methodCode, methodCode), eq(paymentMethods.isActive, 1))).limit(1) : [];
      const method = isOther ? configured : legacy;
      if (!method) throw new CheckoutError("사용할 수 없는 결제수단입니다.", 409);
      const checkout = await activeCheckout(tx, bill.items.map(item => item.orderItemId));
      const checkoutIds = await activeCheckoutIds(tx, bill.items.map(item => item.orderItemId));
      const { paid, coupon } = bill.settlement;
      const deferCompletion = coupon.face > 0;
      const previousCheckoutId = bill.settlement.checkoutIds.length === 1 ? bill.settlement.checkoutIds[0] : checkout?.checkoutId;
      const checkoutPaid = previousCheckoutId ? won((await paymentState(tx, previousCheckoutId)).reduce((sum, row) => sum + row.appliedAmount, 0)) : 0;
      const total = bill.total; const remaining = billRemaining(bill);
      if (deferCompletion && bill.settlement.checkoutIds.length > 1)
        throw new CheckoutError("여러 판매 거래에 결제가 나뉘어 있습니다. 결제 내역을 확인한 뒤 정산해 주세요.");
      if (previousCheckoutId) await ensureCheckoutScope(tx, previousCheckoutId, bill.sessionIds);
      const customerId = body.customerId === undefined || body.customerId === null ? null : Number(body.customerId);
      if (customerId !== null) {
        if (!Number.isSafeInteger(customerId) || customerId <= 0) throw new CheckoutError("\uACE0\uAC1D \uC815\uBCF4\uB97C \uD655\uC778\uD574 \uC8FC\uC138\uC694.", 400);
        const [customer] = await tx.select({ customerId: customers.customerId })
          .from(customers)
          .where(and(eq(customers.customerId, customerId), eq(customers.isActive, 1), eq(customers.isPaymentManaged, 1)))
          .for("update")
          .limit(1);
        if (!customer) throw new CheckoutError("\uACB0\uC81C\uAD00\uB9AC \uC0AC\uC6A9 \uC911\uC778 \uACE0\uAC1D\uB9CC \uC120\uBD88\uAE08\uC744 \uC801\uB9BD\uD560 \uC218 \uC788\uC2B5\uB2C8\uB2E4.", 409);
      }
      if (!remaining) throw new CheckoutError("이미 결제가 완료되었습니다.");
      requestPhase = "validate amount and cash change threshold";
      const entered = Number(body.amount);
      const quantity = configured?.inputType === "QUANTITY" && body.quantityMode !== false ? inputValue : null;
      const unitAmount = configured?.inputType === "QUANTITY" ? Number(configured.unitAmount) : null;
      if (quantity !== null && (!Number.isSafeInteger(unitAmount) || !unitAmount || unitAmount <= 0)) throw new CheckoutError("쿠폰 단가 설정을 확인해 주세요.", 409);
      const tendered = isOther ? (quantity !== null ? quantity * unitAmount! : inputValue) : Number.isSafeInteger(entered) && entered > 0 ? entered : remaining;
      if (!Number.isSafeInteger(tendered) || tendered <= 0 || tendered > 999999999999) throw new CheckoutError("결제 입력값이 너무 큽니다.", 400);
      if (isOther && configured?.inputType === "QUANTITY" && !configured.balancePolicy) throw new CheckoutError("잔액 처리 설정을 확인해 주세요.", 409);
      const isCard = !isOther && method.type === "CARD";
      const overpayment = tendered > remaining;
      const overpaymentConfirmed = body.prepaidOverpaymentConfirmed === true;
      if (isCard && overpayment && !customerId) throw new CheckoutError("\uCE74\uB4DC \uACB0\uC81C\uAE08\uC561\uC774 \uBC1B\uC744\uAE08\uC561\uBCF4\uB2E4 \uB9CE\uC2B5\uB2C8\uB2E4.");
      if (isCard && overpayment && !overpaymentConfirmed) throw new CheckoutError("\uCD08\uACFC \uCE74\uB4DC\uAE08\uC561\uC758 \uC120\uBD88 \uC801\uB9BD \uD655\uC778\uC774 \uD544\uC694\uD569\uB2C8\uB2E4.");
      if (isOther && quantity === null && overpayment && !customerId && configured?.cashChangeEnabled !== 1) throw new CheckoutError("\uBC1B\uC744 \uAE08\uC561\uBCF4\uB2E4 \uB9CE\uC740 \uAE08\uC561\uC740 \uD574\uB2F9 \uACB0\uC81C\uC218\uB2E8\uC73C\uB85C \uCC98\uB9AC\uD560 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4.");
      if (!isOther && method.type !== "CASH" && !isCard && overpayment) throw new CheckoutError("\uBC1B\uC744 \uAE08\uC561\uBCF4\uB2E4 \uB9CE\uC740 \uAE08\uC561\uC740 \uD574\uB2F9 \uACB0\uC81C\uC218\uB2E8\uC73C\uB85C \uCC98\uB9AC\uD560 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4.");
      const applied = isOther || method.type === "CASH" || isCard ? Math.min(tendered, remaining) : tendered;
      // A method with an explicit cash-change rule must use that rule for overpayment;
      // the prepaid-credit confirmation is reserved for methods without cash change.
      const prepaidCredit = overpayment && customerId !== null && overpaymentConfirmed && configured?.cashChangeEnabled !== 1 ? tendered - applied : 0;
      const customerOverpaymentWithoutCredit = overpayment && customerId !== null && !overpaymentConfirmed;
      let otherChange = 0;
      let forfeited = 0;
      if (isOther && configured && overpayment && prepaidCredit === 0) {
        const overage = resolveQuantityOverage({ tenderedAmount: tendered, appliedAmount: applied, balancePolicy: configured.balancePolicy, cashChangeEnabled: configured.cashChangeEnabled, cashChangeMinPercent: configured.cashChangeMinPercent, prepaidCredit, customerId, customerOverpaymentWithoutCredit });
        if (overage.error === "THRESHOLD_MISSING") throw new CheckoutError("현금 거스름 가능 기준 설정을 확인해 주세요.", 409);
        if (overage.error === "THRESHOLD_NOT_MET") throw new CheckoutError(`${configured.cashChangeMinPercent}% 이상 사용 시 현금 거스름 가능`, 409);
        if (overage.error === "CHANGE_DISABLED") throw new CheckoutError("이 결제수단은 현금 거스름을 사용할 수 없습니다.", 409);
        otherChange = overage.cashChange;
        forfeited = overage.forfeited;
      }
      let checkoutId = previousCheckoutId;
      requestPhase = "create or update checkout rows";
      if (!checkoutId) {
        const [created] = await tx.insert(checkouts).values({ subtotalAmount: decimal(bill.gross), discountAmount: decimal(bill.discount), totalAmount: decimal(total), paidAmount: "0.00", status: "OPEN", createdByStaffId: processedByStaffId }).$returningId();
        checkoutId = created.checkoutId;
      }
      await syncCheckoutItems(tx, checkoutId, bill);
      const change = !isOther && method.type === "CASH" && prepaidCredit === 0 ? Math.max(0, tendered - applied) : 0;
      const label = body.otherLabel === "식권" ? "식권" : undefined;
      const cardResult = !isOther && method.type === "CARD" ? await captureCardPayment() : null;
      const recordedAmount = isCard || prepaidCredit > 0 || customerOverpaymentWithoutCredit ? tendered : applied;
      requestPhase = "insert payment row";
      const [createdPayment] = await tx.insert(payments).values({ checkoutId, paymentMethodId: method.id, amount: decimal(recordedAmount), appliedAmount: decimal(applied), customerId, status: "APPROVED", approvalNo: cardResult?.approvalNo ?? null, externalTransactionId: cardResult?.externalTransactionId ?? null, processedByStaffId, note: !isOther && method.type === "CASH" && overpayment ? `현금 수령 ${tendered}원 / 거스름돈 ${change}원` : cardResult ? "DEV/MOCK: VAN 단말 연동 전 수기 카드 처리" : isOther ? null : label }).$returningId();
      await savePaymentSessionAllocations(tx, createdPayment.paymentId, bill, applied);
      if (prepaidCredit > 0 && customerId !== null) await tx.insert(customerPrepaidLedger).values({
        customerId,
        paymentId: createdPayment.paymentId,
        entryType: isCard ? "CARD_OVERPAYMENT" : "PAYMENT_OVERPAYMENT",
        amount: decimal(prepaidCredit),
        reversesLedgerId: null,
        createdByStaffId: processedByStaffId,
      });
      if (isOther && configured) {
        requestPhase = "insert other-payment details";
        await tx.insert(paymentOtherDetails).values({
        paymentId: createdPayment.paymentId, methodNameSnapshot: method.name,
        inputTypeSnapshot: configured.inputType, quantity,
        unitAmountSnapshot: quantity !== null ? unitAmount!.toFixed(2) : null,
        submittedAmount: decimal(tendered), appliedAmount: decimal(applied),
        balancePolicySnapshot: quantity !== null ? (otherChange > 0 ? "CASH_CHANGE" : prepaidCredit > 0 ? null : configured.balancePolicy) : null,
        cashChangeEnabledSnapshot: configured.cashChangeEnabled,
        cashChangeMinPercentSnapshot: configured.cashChangeEnabled === 1 ? configured.cashChangeMinPercent : null,
        cashChangeAmount: decimal(otherChange), forfeitedAmount: decimal(forfeited),
        });
      }
      const nextPaid = checkoutPaid + applied;
      const completed = !deferCompletion && paid + applied >= total;
      requestPhase = "update checkout applied total";
      await tx.update(checkouts).set({ subtotalAmount: decimal(bill.gross), discountAmount: decimal(bill.discount), totalAmount: decimal(total), paidAmount: decimal(nextPaid), status: completed ? "PAID" : "PARTIALLY_PAID", completedAt: completed ? sql`CURRENT_TIMESTAMP` : null }).where(eq(checkouts.checkoutId, checkoutId));
      if (completed) {
        const allCheckoutIds = [...new Set([...checkoutIds, checkoutId])];
        if (allCheckoutIds.length > 1) await tx.update(checkouts).set({ status: "PAID", completedAt: sql`CURRENT_TIMESTAMP` }).where(inArray(checkouts.checkoutId, allCheckoutIds));
      }
      const completedCheckoutIds = completed ? [...new Set([...checkoutIds, checkoutId])] : [];
      if (completed) {
        requestPhase = "assign sale lookup codes";
        await ensureSaleLookupCodes(tx, completedCheckoutIds);
      }
      return { completed, change, tendered, applied, prepaidCredit, tableId, completedCheckoutIds, completedPayments: completed ? await paymentStateForCheckouts(tx, completedCheckoutIds) : [], autoCompleteEnabled: !isOther || configured?.autoCompleteEnabled !== 0, accountTransferPaymentId: isOther && configured?.accountInfoEnabled === 1 && configured?.accountInfoPrintEnabled === 1 ? createdPayment.paymentId : null };
    }, { isolationLevel: "read committed" });
    requestPhase = "refresh checkout snapshot after payment";
    const state = result.completed ? null : await snapshot(tableId, expectedSessionId).catch((error: unknown) => {
      // The mutation already committed. A simultaneous close can invalidate its follow-up display.
      if (error instanceof OrderVisitScopeChanged) return null;
      if (expectedSessionId !== undefined && error instanceof CheckoutError && error.status === 404) return null;
      throw error;
    });
    requestPhase = "load payment history after payment";
    const completedCheckoutIds = "completedCheckoutIds" in result && Array.isArray(result.completedCheckoutIds) ? result.completedCheckoutIds : [];
    const history = result.completed && "completedPayments" in result
      ? result.completedPayments
      : state?.history ?? [];
    return Response.json({ success: true, ...result, completedCheckoutIds, completedPayments: result.completed ? history : undefined, state: state && { gross: state.bill.gross, discounts: state.bill.discounts, total: state.bill.total, billVersion: state.bill.billVersion, paid: state.paid, remaining: state.remaining, coupon: state.coupon, couponReview: state.couponReview, settled: state.settled, prepaidCredit: state.prepaidCredit, checkoutId: state.checkoutId, payments: history, displayCustomerName: state.displayCustomerName, party: state.party, isPartyBill: state.bill.isPartyBill, tableNos: state.bill.tableNos, sessionIds: state.bill.sessionIds } });
  } catch (error) {
    if (error instanceof DailyOpeningRequiredError)
      return Response.json({ success: false, openingRequired: true, message: error.message }, { status: 428 });
    const databaseCode = checkoutErrorCode(error);
    if (requestPhase !== "refresh checkout snapshot after payment" && requestPhase !== "load payment history after payment" &&
      (databaseCode === "ER_LOCK_DEADLOCK" || databaseCode === "ER_LOCK_WAIT_TIMEOUT")) {
      return Response.json({ success: false, message: "다른 계산 또는 주문이 처리 중입니다. 최신 결제 정보를 확인해 주세요." }, { status: 409 });
    }
    if (error instanceof OrderVisitScopeChanged) return Response.json({ success: false, message: error.message }, { status: 409 });
    const knownError = error instanceof CheckoutError;
    const e = knownError ? error : new CheckoutError("결제를 처리할 수 없습니다.", 500);
    const code = knownError ? "CHECKOUT_REJECTED" : databaseCode;
    console.error("[POST /api/checkouts] request failed", { phase: requestPhase, code, status: e.status });
    const debugMessage = !knownError && process.env.NODE_ENV !== "production" ? code : undefined;
    return Response.json({ success: false, message: e.message, ...(debugMessage ? { debugPhase: requestPhase, debugMessage } : {}) }, { status: e.status });
  }
}
