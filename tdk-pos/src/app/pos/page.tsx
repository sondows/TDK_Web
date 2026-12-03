import { and, eq, inArray, like, sql } from "drizzle-orm";
import type { RowDataPacket } from "mysql2";
import { redirect } from "next/navigation";
import { db, pool } from "@/db";
import { customers, diningTables, discountRules, inventoryItems, modifierGroups, modifierOptions, orderItemCancellations, orderItemOptions, orderItems, orders, promotionEvents, systemSettings, tableSessionDiscounts, tableSessionMerges, tableSessions } from "@/db/schema";
import { getCurrentStaff } from "@/lib/auth";
import { maskEmployeeLoginId } from "@/lib/employee-login-id";
import PosShell from "./PosShell";
import { ensureRiceBusinessDay, RICE_ITEM_CODE } from "@/lib/rice-stock";
import { resolveTableLayout } from "@/lib/table-layout";
import { calculateTableFinancials, summarizeSessionFinancials } from "@/lib/table-session-financials";
import { readVisitSettlement } from "@/lib/visit-coupon-store";
import { toQrLanguageDisplayCode } from "@/lib/qr-language-code";
import { loadPosMenuCatalog } from "@/lib/pos-menu-catalog";
import { isQrMenuAddonGroupName } from "@/lib/qr-menu-addon-model";
import { loadQrOrderNotificationCursor, loadQrTableIndicators } from "@/lib/qr-table-indicators";
import { readSessionPromotionSummary } from "@/lib/promotion-store";

type QrOrderLocaleRow = RowDataPacket & { sessionId: number; languageCode: string | null };

export default async function PosPage() {
  const authenticatedStaff = await getCurrentStaff();
  if (!authenticatedStaff) redirect("/tdkpos/login");
  const currentStaff = authenticatedStaff;
  const [tableLayouts, openSessions, activeMerges, catalog, idleResetSetting, quickDiscounts] = await Promise.all([
    db.select({ tableId: diningTables.tableId, tableNo: diningTables.tableNo, tableName: diningTables.tableName, capacity: diningTables.capacity, positionX: diningTables.positionX, positionY: diningTables.positionY, layoutWidth: diningTables.layoutWidth, layoutHeight: diningTables.layoutHeight, rotation: diningTables.rotation }).from(diningTables).where(eq(diningTables.isActive, 1)).orderBy(diningTables.sortOrder),
    db.select({ sessionId: tableSessions.sessionId, tableId: tableSessions.tableId, groupId: tableSessions.groupId, personCount: tableSessions.personCount, babyCount: tableSessions.babyCount, sessionKind: tableSessions.sessionKind, displayName: tableSessions.displayName, openedAtEpoch: sql<number>`UNIX_TIMESTAMP(${tableSessions.openedAt})`, pickupAt: sql<string | null>`DATE_FORMAT(${tableSessions.pickupAt}, '%Y-%m-%d %H:%i:%s')`, pickupPhone: tableSessions.pickupPhone, pickupCustomerId: tableSessions.pickupCustomerId, pickupCustomerName: sql<string | null>`COALESCE(${customers.name}, ${tableSessions.pickupName})` }).from(tableSessions).leftJoin(customers, eq(tableSessions.pickupCustomerId, customers.customerId)).where(eq(tableSessions.status, "OPEN")),
    db.select({ sourceSessionId: tableSessionMerges.sourceSessionId, sourceTableId: tableSessionMerges.sourceTableId, destinationSessionId: tableSessionMerges.destinationSessionId, destinationTableId: tableSessionMerges.destinationTableId }).from(tableSessionMerges).where(eq(tableSessionMerges.status, "ACTIVE")),
    loadPosMenuCatalog(),
    db.select({ value: systemSettings.settingValue }).from(systemSettings).where(eq(systemSettings.settingKey, "pos_idle_reset_seconds")).limit(1),
    db.select({ ruleId: discountRules.discountRuleId, slot: discountRules.posPresetSlot, title: discountRules.discountName, type: discountRules.discountType, value: discountRules.discountValue }).from(discountRules).where(and(inArray(discountRules.posPresetSlot, [1, 2, 3, 4]), eq(discountRules.isActive, 1))).orderBy(discountRules.posPresetSlot),
  ]);
  const { menus: activeMenus, categories: activeCategories, modifiers: activeMenuModifiers, components: activeMenuComponents } = catalog;
  const [qrTableIndicators, qrOrderNotificationCursor] = await Promise.all([
    loadQrTableIndicators(), loadQrOrderNotificationCursor(),
  ]);
  const floorSessions = openSessions.filter((session): session is typeof session & { tableId: number } => session.tableId !== null);
  const openSessionIds = new Set(openSessions.map(session => session.sessionId));
  const activeOpenMerges = activeMerges.filter(merge => openSessionIds.has(merge.sourceSessionId) && openSessionIds.has(merge.destinationSessionId));
  const mergedSourceSessionIds = new Set(activeOpenMerges.map(merge => merge.sourceSessionId));
  const visibleSessionByTableId = new Map(floorSessions.filter(session => !mergedSourceSessionIds.has(session.sessionId)).map(session => [session.tableId, session]));
  const tableNoById = new Map(tableLayouts.map(table => [table.tableId, table.tableNo]));
  const mergedSourceNosByDestinationId = new Map<number, string[]>();
  const mergedSourceSessionIdsByDestinationId = new Map<number, number[]>();
  activeOpenMerges.forEach(merge => mergedSourceNosByDestinationId.set(merge.destinationTableId, [...(mergedSourceNosByDestinationId.get(merge.destinationTableId) ?? []), tableNoById.get(merge.sourceTableId) ?? String(merge.sourceTableId)]));
  activeOpenMerges.forEach(merge => mergedSourceSessionIdsByDestinationId.set(merge.destinationTableId, [...(mergedSourceSessionIdsByDestinationId.get(merge.destinationTableId) ?? []), merge.sourceSessionId]));
  const sessionIds = openSessions.map(session => session.sessionId);
  const customerSessionRows = sessionIds.length
    ? (await pool.query<Array<RowDataPacket & { sessionId: number; customerName: string | null; paidAt: Date; paymentId: number }>>(`
        SELECT linked.sessionId,linked.customerName,linked.paidAt,linked.paymentId FROM (
          SELECT psa.session_id AS sessionId,c.name AS customerName,p.paid_at AS paidAt,p.payment_id AS paymentId
          FROM payments p LEFT JOIN customers c ON c.customer_id=p.customer_id
          INNER JOIN payment_session_allocations psa ON psa.payment_id=p.payment_id
          WHERE p.status='APPROVED' AND psa.session_id IN (?)
          UNION ALL
          SELECT DISTINCT o.session_id AS sessionId,c.name AS customerName,p.paid_at AS paidAt,p.payment_id AS paymentId
          FROM payments p LEFT JOIN customers c ON c.customer_id=p.customer_id
          INNER JOIN checkout_items ci ON ci.checkout_id=p.checkout_id
          INNER JOIN order_items oi ON oi.order_item_id=ci.order_item_id
          INNER JOIN orders o ON o.order_id=oi.order_id
          WHERE p.status='APPROVED' AND o.session_id IN (?)
            AND NOT EXISTS (SELECT 1 FROM payment_session_allocations psa WHERE psa.payment_id=p.payment_id)
        ) linked ORDER BY linked.paidAt DESC,linked.paymentId DESC`, [sessionIds, sessionIds]))[0]
    : [];
  const customerNameBySessionId = new Map<number, string | null>();
  for (const row of customerSessionRows) {
    if (!customerNameBySessionId.has(Number(row.sessionId))) customerNameBySessionId.set(Number(row.sessionId), row.customerName);
  }
  const tables = tableLayouts.map(table => {
    const session = visibleSessionByTableId.get(table.tableId);
    return {
      ...table,
      ...(session ?? { sessionId: null, groupId: null, personCount: null, babyCount: null, openedAtEpoch: null }),
      customerName: session ? session.pickupCustomerName ?? customerNameBySessionId.get(session.sessionId) ?? null : null,
      mergedSourceTableNos: (mergedSourceNosByDestinationId.get(table.tableId) ?? []).sort((a, b) => a.localeCompare(b, "ko", { numeric: true })),
      mergedSourceSessionIds: [...new Set(mergedSourceSessionIdsByDestinationId.get(table.tableId) ?? [])],
    };
  });
  const qrOrderLocaleRows: QrOrderLocaleRow[] = sessionIds.length
    ? (await pool.query<QrOrderLocaleRow[]>(`SELECT qs.session_id AS sessionId, qs.language_code AS languageCode
        FROM qr_orders qo
        INNER JOIN qr_sessions qs ON qs.qr_session_id = qo.qr_session_id
        WHERE qs.session_id IN (?)
        ORDER BY qo.ordered_at DESC, qo.qr_order_id DESC`, [sessionIds]))[0]
    : [];
  const qrOrderLocaleBySessionId = new Map<number, string | null>();
  qrOrderLocaleRows.forEach(row => {
    if (!qrOrderLocaleBySessionId.has(row.sessionId)) qrOrderLocaleBySessionId.set(row.sessionId, toQrLanguageDisplayCode(row.languageCode));
  });
  const discounts = sessionIds.length ? await db.select({ sessionId: tableSessionDiscounts.sessionId, discountType: tableSessionDiscounts.discountType, label: tableSessionDiscounts.label, discountAmount: tableSessionDiscounts.discountAmount, discountRate: tableSessionDiscounts.discountRate }).from(tableSessionDiscounts).where(inArray(tableSessionDiscounts.sessionId, sessionIds)) : [];
  const sessionOrders = sessionIds.length ? await db.select({ sessionId: orders.sessionId, orderId: orders.orderId, orderedAtEpoch: sql<number>`UNIX_TIMESTAMP(${orders.orderedAt})`, status: orders.status }).from(orders).where(inArray(orders.sessionId, sessionIds)).orderBy(orders.orderId) : [];
  const orderIds = sessionOrders.map((order) => order.orderId);
  const items = orderIds.length ? await db.select({ orderItemId: orderItems.orderItemId, orderId: orderItems.orderId, menuId: orderItems.menuId, parentOrderItemId: orderItems.parentOrderItemId, itemType: orderItems.itemType, actualComponentQty: orderItems.actualComponentQty, itemName: orderItems.itemName, qty: orderItems.qty, unitPrice: orderItems.unitPrice, discountAmount: orderItems.discountAmount, totalAmount: orderItems.totalAmount, status: orderItems.status }).from(orderItems).where(inArray(orderItems.orderId, orderIds)).orderBy(orderItems.orderItemId) : [];
  const itemIds = items.map(item => item.orderItemId);
  const itemOptions = itemIds.length ? await db.select({ orderItemId: orderItemOptions.orderItemId, modifierOptionId: orderItemOptions.modifierOptionId, optionName: orderItemOptions.optionName, qty: orderItemOptions.qty, unitPrice: orderItemOptions.unitPrice, groupName: modifierGroups.posName }).from(orderItemOptions).leftJoin(modifierOptions, eq(orderItemOptions.modifierOptionId, modifierOptions.modifierOptionId)).leftJoin(modifierGroups, eq(modifierOptions.modifierGroupId, modifierGroups.modifierGroupId)).where(inArray(orderItemOptions.orderItemId, itemIds)) : [];
  const cancellations = itemIds.length ? await db.select({ cancellationId: orderItemCancellations.cancellationId, orderItemId: orderItemCancellations.orderItemId, cancelledQty: orderItemCancellations.cancelledQty, cancelledAmount: orderItemCancellations.cancelledAmount, cancellationReason: orderItemCancellations.cancellationReason, cancelledAt: orderItemCancellations.cancelledAt, cancelledByStaffId: orderItemCancellations.cancelledByStaffId }).from(orderItemCancellations).where(inArray(orderItemCancellations.orderItemId, itemIds)).orderBy(orderItemCancellations.cancelledAt) : [];
  const orderSessionById = new Map(sessionOrders.map((order) => [order.orderId, order.sessionId]));
  const orderStatusById = new Map(sessionOrders.map((order) => [order.orderId, order.status]));
  const amountDueBySession = new Map<number, number>();
  const cancellationsByItem = new Map<number, typeof cancellations>(); cancellations.forEach(cancellation => cancellationsByItem.set(cancellation.orderItemId, [...(cancellationsByItem.get(cancellation.orderItemId) ?? []), cancellation]));
  const optionsByItem = new Map<number, typeof itemOptions>(); itemOptions.forEach(option => optionsByItem.set(option.orderItemId, [...(optionsByItem.get(option.orderItemId) ?? []), option]));
  const orderDetails = sessionOrders.map(order => ({ orderId: order.orderId, sessionId: order.sessionId, orderedAt: new Date(Number(order.orderedAtEpoch) * 1000).toISOString(), status: order.status, items: items.filter(item => item.orderId === order.orderId).map(item => { const itemCancellations = cancellationsByItem.get(item.orderItemId) ?? []; const cancelledQty = itemCancellations.reduce((sum, cancellation) => sum + cancellation.cancelledQty, 0); const actualQty = item.actualComponentQty ?? item.qty; return { ...item, cancelledQty, effectiveQty: order.status === "CANCELLED" || item.status === "CANCELLED" ? 0 : Math.max(0, actualQty - cancelledQty), options: (optionsByItem.get(item.orderItemId) ?? []).map(({ groupName, ...option }) => ({ ...option, independentQty: isQrMenuAddonGroupName(groupName ?? "") })), cancellations: itemCancellations.map(cancellation => ({ ...cancellation, cancelledAt: cancellation.cancelledAt.toISOString() })) }; }) }));
  items.forEach((item) => {
    const sessionId = orderSessionById.get(item.orderId);
    const effectiveQty = orderStatusById.get(item.orderId) === "CANCELLED" || item.status === "CANCELLED" ? 0 : Math.max(0, item.qty - (cancellationsByItem.get(item.orderItemId) ?? []).reduce((sum, cancellation) => sum + cancellation.cancelledQty, 0));
    const addonTotal = (optionsByItem.get(item.orderItemId) ?? []).filter(option => isQrMenuAddonGroupName(option.groupName ?? "")).reduce((sum, option) => sum + Number(option.unitPrice) * option.qty, 0);
    const lineTotal = item.itemType === "SERVICE" ? 0 : (Number(item.totalAmount) - addonTotal) * effectiveQty / Math.max(1, item.qty) + addonTotal;
    if (sessionId && effectiveQty > 0) amountDueBySession.set(sessionId, (amountDueBySession.get(sessionId) ?? 0) + lineTotal);
  });
  const discountBySessionId = new Map<number, number>();
  discounts.forEach(discount => discountBySessionId.set(discount.sessionId, (discountBySessionId.get(discount.sessionId) ?? 0) + Number(discount.discountAmount)));
  const promotionSessionRows = sessionIds.length ? await db.selectDistinct({ sessionId: promotionEvents.sessionId })
    .from(promotionEvents).where(and(inArray(promotionEvents.sessionId, sessionIds), like(promotionEvents.requestKey, "promo:order:%"))) : [];
  const promotionSummaries = await Promise.all(promotionSessionRows.map(({ sessionId }) =>
    db.transaction(tx => readSessionPromotionSummary(tx, sessionId))));
  promotionSummaries.forEach(summary => discountBySessionId.set(summary.sessionId,
    (discountBySessionId.get(summary.sessionId) ?? 0) + summary.discount));
  const balances = new Map(sessionIds.map(sessionId =>
    [sessionId, Math.max(0, Math.floor((amountDueBySession.get(sessionId) ?? 0) - (discountBySessionId.get(sessionId) ?? 0)))]));
  const { paidBySession: prepaidBySessionId } = await readVisitSettlement(db, balances);
  const tableFinancials = calculateTableFinancials({
    tableScopes: tables.filter(table => table.sessionId !== null).map(table => ({ tableId: table.tableId, sessionIds: [table.sessionId!, ...table.mergedSourceSessionIds] })),
    grossBySessionId: amountDueBySession,
    discountBySessionId,
    prepaidBySessionId,
  });
  const sessionFinancials = openSessions.map(({ sessionId }) => ({
    sessionId,
    ...summarizeSessionFinancials({ sessionIds: [sessionId], grossBySessionId: amountDueBySession, discountBySessionId, prepaidBySessionId }),
  }));
  const takeouts = openSessions.filter(session => session.sessionKind !== "DINE_IN" && session.displayName).map(session => {
    const financials = sessionFinancials.find(row => row.sessionId === session.sessionId);
    return { tableId: -session.sessionId, tableNo: session.displayName!, tableName: null, capacity: 0, positionX: 0, positionY: 0, layoutWidth: 0, layoutHeight: 0, rotation: 0, amountDue: financials?.remaining ?? 0, prepaidAmount: financials?.prepaid ?? 0, paymentTotal: financials?.total ?? 0, sessionId: session.sessionId, groupId: null, personCount: 0, babyCount: 0, openedAt: new Date(Number(session.openedAtEpoch) * 1000).toISOString(), mergedSourceTableNos: [], mergedSourceSessionIds: [], sessionKind: session.sessionKind, pickupAt: session.pickupAt, pickupPhone: session.pickupPhone, pickupCustomerId: session.pickupCustomerId, pickupCustomerName: session.pickupCustomerName };
  });
  const [riceItem] = await db.select({ id: inventoryItems.inventoryItemId }).from(inventoryItems).where(and(eq(inventoryItems.itemCode, RICE_ITEM_CODE), eq(inventoryItems.isActive, 1))).limit(1);
  const riceCurrentQty = riceItem ? await db.transaction(tx => ensureRiceBusinessDay(tx)) : null;
  const idleResetSeconds = Math.max(0, Number(idleResetSetting[0]?.value ?? 60));
  return <PosShell qrOrderNotificationCursor={qrOrderNotificationCursor} qrOrderTables={[...qrTableIndicators.values()]} takeouts={takeouts} riceCurrentQty={riceCurrentQty} sessionFinancials={sessionFinancials} discounts={discounts} idleResetSeconds={Number.isInteger(idleResetSeconds) ? idleResetSeconds : 0} quickDiscounts={quickDiscounts.filter(rule => rule.slot !== null && (rule.type === "AMOUNT" || rule.type === "RATE")).map(rule => ({ ruleId: rule.ruleId, slot: rule.slot!, title: rule.title, type: rule.type === "RATE" ? "PERCENT" as const : "AMOUNT" as const, value: Number(rule.value) }))} staffName={maskEmployeeLoginId(currentStaff.loginId)} tables={tables.map((table, index) => { const financials = tableFinancials.get(table.tableId); const qrIndicator = qrTableIndicators.get(table.tableId); return { ...table, ...resolveTableLayout({ positionX: table.positionX === null ? undefined : Number(table.positionX), positionY: table.positionY === null ? undefined : Number(table.positionY), layoutWidth: table.layoutWidth === null ? undefined : Number(table.layoutWidth), layoutHeight: table.layoutHeight === null ? undefined : Number(table.layoutHeight), rotation: table.rotation }, index), amountDue: table.sessionId ? financials?.remaining ?? 0 : 0, prepaidAmount: table.sessionId ? financials?.prepaid ?? 0 : 0, paymentTotal: table.sessionId ? financials?.total ?? 0 : 0, hasQrOrder: table.sessionId !== null && qrOrderLocaleBySessionId.has(table.sessionId), qrLanguageCode: table.sessionId === null ? null : qrOrderLocaleBySessionId.get(table.sessionId) ?? null, hasActiveQrToken: qrIndicator?.hasActiveQrToken ?? false, hasPendingQrOrder: qrIndicator?.hasPendingQrOrder ?? false, hasQrOrderHistory: qrIndicator?.hasQrOrderHistory ?? false, openedAt: table.openedAtEpoch === null ? null : new Date(Number(table.openedAtEpoch) * 1000).toISOString() }; })} menus={activeMenus} menuComponents={activeMenuComponents} categories={activeCategories} menuModifiers={activeMenuModifiers} orders={sessionOrders.map(order => ({ ...order, orderedAt: new Date(Number(order.orderedAtEpoch) * 1000) }))} orderItems={items} orderDetails={orderDetails} />;
}
