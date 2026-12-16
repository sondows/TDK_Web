import "server-only";

import { and, eq, inArray } from "drizzle-orm";
import { createHash } from "node:crypto";
import type { db } from "@/db";
import { customers, diningTables, orderItemCancellations, orderItemOptions, orderItems, orders,
  tableSessionDiscounts, tableSessionMerges, tableSessions } from "@/db/schema";

import { readSessionPromotionSummary } from "@/lib/promotion-store";
import { posConfirmedPromotionDisplay } from "@/lib/pos-confirmed-promotion-display";
import { summarizeSessionFinancials } from "@/lib/table-session-financials";
import { readOrderVisitScope } from "@/lib/order-visit-lock";

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonical(item)]));
  return value;
}


type DetailTx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export async function readHosTableDetail(tx: DetailTx, tableId: number): Promise<Response> {
    const [table] = await tx.select({ tableId: diningTables.tableId, tableNo: diningTables.tableNo,
      tableName: diningTables.tableName, capacity: diningTables.capacity }).from(diningTables)
      .where(and(eq(diningTables.tableId, tableId), eq(diningTables.isActive, 1))).limit(1);
    if (!table) return Response.json({ success: false }, { status: 404 });
    const activeSessions = await tx.select({ sessionId: tableSessions.sessionId, groupId: tableSessions.groupId,
      customerId: tableSessions.pickupCustomerId, customerName: customers.name,
      personCount: tableSessions.personCount, babyCount: tableSessions.babyCount, openedAt: tableSessions.openedAt })
      .from(tableSessions).leftJoin(customers, eq(customers.customerId, tableSessions.pickupCustomerId))
      .where(and(eq(tableSessions.tableId, tableId), eq(tableSessions.status, "OPEN"))).limit(2);
    if (activeSessions.length > 1) return Response.json({ success: false, message: "테이블 이용 정보를 확인해 주세요." }, { status: 409 });
    const [main] = activeSessions;
    if (!main) return Response.json({ success: true, table, session: null, orders: [], promotionDiscount: 0,
      confirmedAmounts: { subtotal: 0, promotionDiscount: 0, sessionDiscountTotal: 0, totalDiscount: 0, finalTotal: 0 } },
      { headers: { "Cache-Control": "no-store" } });
    const mergeRows = await tx.select({ sourceSessionId: tableSessionMerges.sourceSessionId })
      .from(tableSessionMerges).where(and(eq(tableSessionMerges.destinationSessionId, main.sessionId),
        eq(tableSessionMerges.status, "ACTIVE")));
    const sessionIds = [main.sessionId, ...mergeRows.map(row => row.sourceSessionId)];
    const promotionSummaries = [];
    for (const sessionId of sessionIds) promotionSummaries.push(await readSessionPromotionSummary(tx, sessionId));
    const promotionDiscount = promotionSummaries.reduce((sum, summary) => sum + summary.discount, 0);
    const manualDiscounts = await tx.select({ id: tableSessionDiscounts.tableSessionDiscountId,
      sessionId: tableSessionDiscounts.sessionId, name: tableSessionDiscounts.label,
      amount: tableSessionDiscounts.discountAmount }).from(tableSessionDiscounts)
      .where(inArray(tableSessionDiscounts.sessionId, sessionIds));
    const orderRows = await tx.select({ orderId: orders.orderId, sessionId: orders.sessionId,
      orderedAt: orders.orderedAt, status: orders.status, totalAmount: orders.totalAmount })
      .from(orders).where(inArray(orders.sessionId, sessionIds)).orderBy(orders.orderId);
    const orderIds = orderRows.map(row => row.orderId);
    const items = orderIds.length ? await tx.select({ orderItemId: orderItems.orderItemId, orderId: orderItems.orderId,
      menuId: orderItems.menuId, parentOrderItemId: orderItems.parentOrderItemId, itemType: orderItems.itemType,
      itemName: orderItems.itemName, qty: orderItems.qty, actualComponentQty: orderItems.actualComponentQty,
      unitPrice: orderItems.unitPrice, totalAmount: orderItems.totalAmount, status: orderItems.status })
      .from(orderItems).where(inArray(orderItems.orderId, orderIds)).orderBy(orderItems.orderItemId) : [];
    const itemIds = items.map(row => row.orderItemId);
    const [options, cancels] = itemIds.length ? await Promise.all([
      tx.select({ orderItemId: orderItemOptions.orderItemId, modifierOptionId: orderItemOptions.modifierOptionId,
        optionName: orderItemOptions.optionName, qty: orderItemOptions.qty, unitPrice: orderItemOptions.unitPrice })
        .from(orderItemOptions).where(inArray(orderItemOptions.orderItemId, itemIds)),
      tx.select({ cancellationId: orderItemCancellations.cancellationId, orderItemId: orderItemCancellations.orderItemId,
        cancelledQty: orderItemCancellations.cancelledQty, cancellationReason: orderItemCancellations.cancellationReason,
        cancelledAt: orderItemCancellations.cancelledAt }).from(orderItemCancellations)
        .where(inArray(orderItemCancellations.orderItemId, itemIds)).orderBy(orderItemCancellations.cancelledAt),
    ]) : [[], []];
    const byOptions = new Map<number, typeof options>();
    for (const option of options) byOptions.set(option.orderItemId,
      [...(byOptions.get(option.orderItemId) ?? []), option]);
    const byCancels = new Map<number, typeof cancels>();
    for (const cancel of cancels) byCancels.set(cancel.orderItemId,
      [...(byCancels.get(cancel.orderItemId) ?? []), cancel]);
    const responseOrders = orderRows.map(order => ({ ...order,
      items: items.filter(item => item.orderId === order.orderId).map(item => {
        const itemCancels = byCancels.get(item.orderItemId) ?? [];
        const cancelledQty = itemCancels.reduce((sum, row) => sum + row.cancelledQty, 0);
        const originalQty = item.actualComponentQty ?? item.qty;
        return { ...item, cancelledQty,
          effectiveQty: order.status === "CANCELLED" || item.status === "CANCELLED" ? 0 : Math.max(0, originalQty - cancelledQty),
          options: byOptions.get(item.orderItemId) ?? [], cancellations: itemCancels };
      }),
    }));
    const grossBySessionId = new Map<number, number>();
    for (const order of responseOrders) for (const item of order.items) {
      const qty = order.status === "CANCELLED" || item.status === "CANCELLED" ? 0 : Math.max(0, item.qty - item.cancelledQty);
      const amount = item.itemType === "SERVICE" ? 0 : Number(item.unitPrice) * qty;
      grossBySessionId.set(order.sessionId, (grossBySessionId.get(order.sessionId) ?? 0) + amount);
    }
    const discountBySessionId = new Map<number, number>();
    for (const summary of promotionSummaries) discountBySessionId.set(summary.sessionId, summary.discount);
    for (const discount of manualDiscounts) discountBySessionId.set(discount.sessionId,
      (discountBySessionId.get(discount.sessionId) ?? 0) + Number(discount.amount));
    const financials = summarizeSessionFinancials({ sessionIds, grossBySessionId, discountBySessionId, prepaidBySessionId: new Map() });
    const confirmedAmounts = { subtotal: financials.gross, promotionDiscount,
      sessionDiscountTotal: manualDiscounts.reduce((sum, discount) => sum + Number(discount.amount), 0),
      totalDiscount: financials.discount, finalTotal: financials.total };
    const visibleItems = new Map(responseOrders.flatMap(order => order.items
      .filter(item => item.effectiveQty > 0 && item.itemType !== "COMPONENT")
      .map(item => [item.orderItemId, order.orderId] as const)));
    const rules = promotionSummaries.flatMap(summary => summary.rules);
    const display = posConfirmedPromotionDisplay(rules, visibleItems);
    const allocationIds = new Map<string, number[]>();
    for (const rule of rules) for (const allocation of rule.allocations) {
      if (!Number.isFinite(rule.unassignedAmount) || rule.unassignedAmount < 0 ||
        rule.allocations.some(a => !Number.isFinite(a.amount) || a.amount <= 0) ||
        rule.unassignedAmount + rule.allocations.reduce((sum, a) => sum + a.amount, 0) !== rule.discount) continue;
      if (allocation.orderItemIds.length !== 1) continue;
      const key = `${rule.promotionId}:${allocation.orderId}:${allocation.orderItemIds[0]}:${allocation.amount}`;
      allocationIds.set(key, [...(allocationIds.get(key) ?? []), allocation.eventId]);
    }
    const byItem = [...display.byItem].flatMap(([orderItemId, discounts]) => discounts.map(discount => ({
      ...discount, orderItemId, orderId: visibleItems.get(orderItemId),
      menuId: items.find(item => item.orderItemId === orderItemId)?.menuId ?? null,
      eventId: allocationIds.get(`${discount.promotionId}:${visibleItems.get(orderItemId)}:${orderItemId}:${discount.amount}`)?.shift() ?? null,
    })));
    const scope = await readOrderVisitScope(tx, { sessionIds: [main.sessionId] });
    const snapshotData = { tableId, sessionId: main.sessionId, scope, sessionIds,
      orders: responseOrders.map(order => ({ orderId: order.orderId, sessionId: order.sessionId, status: order.status,
        items: order.items.map(item => ({ orderItemId: item.orderItemId, menuId: item.menuId,
          parentOrderItemId: item.parentOrderItemId, itemType: item.itemType, status: item.status,
          qty: item.qty, actualComponentQty: item.actualComponentQty, effectiveQty: item.effectiveQty,
          unitPrice: item.unitPrice, totalAmount: item.totalAmount, options: item.options })) })),
      confirmedAmounts, manualDiscounts, promotions: promotionSummaries.map(summary => ({ sessionId: summary.sessionId, rules: summary.rules })) };
    const orderSnapshot = createHash("sha256").update(JSON.stringify(canonical(snapshotData))).digest("hex");
    return Response.json({ success: true, table,
      session: { sessionId: main.sessionId, groupId: main.groupId, customerId: main.customerId,
        customerName: main.customerName, personCount: main.personCount,
        babyCount: main.babyCount, openedAt: main.openedAt, relatedSessionIds: sessionIds },
      orders: responseOrders, orderSnapshot, promotionDiscount, confirmedAmounts, confirmedDiscounts: { byItem, unassigned: display.unassigned,
        sessionDiscounts: manualDiscounts.map(discount => ({ ...discount, amount: Number(discount.amount) })) },
    }, { headers: { "Cache-Control": "no-store" } });
}
