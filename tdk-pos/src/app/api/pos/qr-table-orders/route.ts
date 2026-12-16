import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { createHash } from "node:crypto";
import { db } from "@/db";
import { diningTables, menus, promotionEvents, promotions, qrCodes, qrOrderItemOptions, qrOrderItems, qrOrders, qrSessions, qrTableLinks, qrTableOrderClaims, tableSessions } from "@/db/schema";
import { confirmQrTableOrderClaim, releasePendingQrTableOrderClaim } from "@/lib/qr-table-order-claims";
import { getCurrentStaff } from "@/lib/auth";
import { getCurrentHosStaff } from "@/lib/hos-auth";
import { assignQrOrderRoundNumbers } from "@/lib/qr-pending-order-rounds";
import { DailyOpeningRequiredError, ensureDailyOpeningCash } from "@/lib/daily-opening-cash";
import { lockBusinessMutex } from "@/lib/business-session";
import { buildWaitOrderSnapshots, insertWaitOrderAsPosOrder, type WaitOrderInputItem } from "@/lib/qr-wait-pos-order";
import { canBindAcceptedQrOrderSession, canProcessQrOrder, qrOrderBlockReason } from "@/lib/qr-processing-policy";
import { qrCustomerSessionExpiredSql } from "@/lib/qr-session-expiry-policy";
import { findOpenPromotionSession, previewOrderPromotions } from "@/lib/promotion-store";
import { qrOrderPeople } from "@/lib/qr-orders-list-model";
import { hasPositiveQrApprovalQuantity, parseQrApprovalEdit, parseQrApprovalPreviewQuantities, qrApprovalBaselineMatches } from "@/lib/qr-order-approval-edit";
import { previewIncrementalQrApprovalPromotions } from "@/lib/qr-promotion-preview-model";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const staff = await getCurrentStaff() ?? await getCurrentHosStaff();
  if (!staff) return Response.json({ success: false }, { status: 401 });
  try {
    const previewId = new URL(request.url).searchParams.get("promotionOrderId");
    const rows = await db.select({ qrOrderId: qrOrders.qrOrderId, status: qrOrders.status, tableId: diningTables.tableId,
      tableNo: diningTables.tableNo, sessionId: qrSessions.sessionId, qrTableId: qrSessions.tableId, qrSessionId: qrOrders.qrSessionId, languageCode: qrSessions.languageCode,
      qrSessionStatus: qrSessions.status, tableSessionStatus: tableSessions.status, tableSessionKind: tableSessions.sessionKind,
      expired: qrCustomerSessionExpiredSql(qrSessions.createdAt, qrSessions.sessionId),
      currentQrValid: sql<boolean>`EXISTS (SELECT 1 FROM qr_table_links active_link INNER JOIN qr_codes active_code ON active_code.qr_code_id = active_link.qr_code_id WHERE active_link.table_id = ${diningTables.tableId} AND active_code.status = 'IN_USE' AND active_code.target_type = 'TABLE_ORDER')`,
      totalAmount: qrOrders.totalAmount, visitorAdultCount: qrOrders.visitorAdultCount, visitorChildCount: qrOrders.visitorChildCount,
      orderedAt: sql<string>`DATE_FORMAT(${qrOrders.orderedAt}, '%Y-%m-%dT%H:%i:%s')`, note: qrOrders.note })
      .from(qrOrders).innerJoin(qrSessions, eq(qrSessions.qrSessionId, qrOrders.qrSessionId))
      .leftJoin(tableSessions, eq(tableSessions.sessionId, qrSessions.sessionId))
      .innerJoin(diningTables, eq(diningTables.tableId, sql`COALESCE(${tableSessions.tableId}, ${qrSessions.tableId})`))
      .where(and(eq(diningTables.isActive, 1), or(
        eq(qrOrders.status, "PENDING"),
        and(inArray(qrOrders.status, ["ACCEPTED", "REJECTED", "CANCELLED"]),
          eq(tableSessions.status, "OPEN"), eq(tableSessions.sessionKind, "DINE_IN")),
      )))
      .orderBy(asc(qrOrders.orderedAt), asc(qrOrders.qrOrderId));
    const numberedOrders = assignQrOrderRoundNumbers(rows.map(row => ({ ...row, qrOrderId: Number(row.qrOrderId),
      tableId: Number(row.tableId), sessionId: row.sessionId === null ? null : Number(row.sessionId) })));
    const pendingOrders = numberedOrders.filter(order => order.status === "PENDING");
    const tableIds = [...new Set(pendingOrders.map(order => order.tableId))];
    const visits = tableIds.length ? await db.select({ tableId: tableSessions.tableId, adult: tableSessions.personCount,
      child: tableSessions.babyCount, source: tableSessions.peopleCountSource }).from(tableSessions)
      .where(and(inArray(tableSessions.tableId, tableIds), eq(tableSessions.status, "OPEN"), eq(tableSessions.sessionKind, "DINE_IN"))) : [];
    const ids = pendingOrders.map(order => order.qrOrderId);
    const items = ids.length ? await db.select({ qrOrderId: qrOrderItems.qrOrderId, qrOrderItemId: qrOrderItems.qrOrderItemId,
      menuId: qrOrderItems.menuId, itemName: qrOrderItems.itemName, qty: qrOrderItems.qty,
      unitPrice: qrOrderItems.unitPrice, totalAmount: qrOrderItems.totalAmount })
      .from(qrOrderItems).where(inArray(qrOrderItems.qrOrderId, ids)).orderBy(asc(qrOrderItems.qrOrderItemId)) : [];
    const itemIds = items.map(item => Number(item.qrOrderItemId));
    const options = itemIds.length ? await db.select({ qrOrderItemId: qrOrderItemOptions.qrOrderItemId,
      optionName: qrOrderItemOptions.optionName, qty: qrOrderItemOptions.qty, totalAmount: qrOrderItemOptions.totalAmount }).from(qrOrderItemOptions)
      .where(inArray(qrOrderItemOptions.qrOrderItemId, itemIds)) : [];
    const orders = pendingOrders.map(order => {
      const blockedReason = qrOrderBlockReason({ customerStatus: order.qrSessionStatus, customerExpired: Boolean(order.expired),
        customerSessionId: order.sessionId === null ? null : Number(order.sessionId),
        tableSessionOpen: order.tableSessionStatus === "OPEN" && order.tableSessionKind === "DINE_IN",
        tableIdMatches: order.qrTableId === null || Number(order.qrTableId) === Number(order.tableId), currentQrValid: Boolean(order.currentQrValid) });
      return ({ ...order, canAccept: blockedReason === null, blockedReason,
      people: qrOrderPeople(visits.filter(visit => Number(visit.tableId) === order.tableId).length === 1
        ? visits.find(visit => Number(visit.tableId) === order.tableId)! : null,
        { adult: order.visitorAdultCount, child: order.visitorChildCount }),
      qrSessionId: Number(order.qrSessionId), totalAmount: String(order.totalAmount),
      items: items.filter(item => Number(item.qrOrderId) === order.qrOrderId).map(item => ({ ...item,
        qrOrderItemId: Number(item.qrOrderItemId), menuId: Number(item.menuId), qty: Number(item.qty), totalAmount: String(item.totalAmount),
        options: options.filter(option => Number(option.qrOrderItemId) === Number(item.qrOrderItemId)).map(option => ({
          ...option, qty: Number(option.qty), totalAmount: String(option.totalAmount),
        })) })) });
    });
    const headers = { "Cache-Control": "no-store" };
    if (previewId !== null) {
      const order = orders.find(candidate => candidate.qrOrderId === Number(previewId) && candidate.canAccept);
      if (!order) return Response.json({ success: false, message: "승인 가능한 대기 주문을 찾을 수 없습니다." }, { status: 409, headers });
      const quantities = parseQrApprovalPreviewQuantities(new URL(request.url).searchParams.get("quantities"),
        order.items.map(item => ({ qrOrderItemId: item.qrOrderItemId, qty: item.qty })));
      if (!quantities) return Response.json({ success: false, message: "미리보기 수량을 확인해 주세요." }, { status: 400, headers });
      const orderIndex = orders.findIndex(candidate => candidate.qrOrderId === order.qrOrderId);
      const earlierOrders = order.sessionId === null ? [] : orders.slice(0, orderIndex).filter(candidate =>
        candidate.canAccept && candidate.sessionId === order.sessionId);
      const priorRows = earlierOrders.flatMap(candidate => candidate.items.map(item => ({ qrOrderItemId: item.qrOrderItemId, qty: item.qty })));
      const pendingQuantities = parseQrApprovalPreviewQuantities(new URL(request.url).searchParams.get("pendingQuantities"), priorRows);
      if (!pendingQuantities) return Response.json({ success: false, message: "회차의 미리보기 수량을 확인해 주세요." }, { status: 400, headers });
      const preview = await db.transaction(async tx => {
        const sessionId = await findOpenPromotionSession(tx, order.tableId, order.sessionId);
        const priorSales = earlierOrders.flatMap(candidate => candidate.items.map(item => ({
          menuId: item.menuId, quantity: pendingQuantities.find(row => row.qrOrderItemId === item.qrOrderItemId)?.qty ?? item.qty,
          unitPrice: Number(item.unitPrice),
        })).filter(item => item.quantity > 0));
        const currentSales = order.items.flatMap(item => {
          const quantity = quantities.find(row => row.qrOrderItemId === item.qrOrderItemId)?.qty ?? item.qty;
          return quantity > 0 ? [{ menuId: item.menuId, quantity, unitPrice: Number(item.unitPrice) }] : [];
        });
        return previewIncrementalQrApprovalPromotions(
          sales => previewOrderPromotions(tx, sessionId, sales), priorSales, currentSales);
      }, { isolationLevel: "repeatable read", accessMode: "read only" });
      return Response.json({ success: true, preview }, { headers });
    }
    const pendingSessionIds = [...new Set(orders.flatMap(order => order.sessionId === null ? [] : [order.sessionId]))];
    const menuIds = [...new Set(items.map(item => Number(item.menuId)))];
    const menuContext = menuIds.length ? await db.select({ menuId: menus.menuId, price: menus.price, isActive: menus.isActive })
      .from(menus).where(inArray(menus.menuId, menuIds)).orderBy(asc(menus.menuId)) : [];
    const ruleContext = menuIds.length ? await db.select({ promotionId: promotions.promotionId, menuId: promotions.menuId,
      revision: promotions.revision, enabled: promotions.enabled, startsAt: promotions.startsAt, endsAt: promotions.endsAt,
      buyQuantity: promotions.buyQuantity, rewardQuantity: promotions.rewardQuantity, value: promotions.value })
      .from(promotions).where(inArray(promotions.menuId, menuIds)).orderBy(asc(promotions.promotionId)) : [];
    const eventContext = pendingSessionIds.length ? await db.select({ eventId: promotionEvents.eventId,
      sessionId: promotionEvents.sessionId, requestKey: promotionEvents.requestKey, eventType: promotionEvents.eventType,
      discountDelta: promotionEvents.discountDelta }).from(promotionEvents)
      .where(inArray(promotionEvents.sessionId, pendingSessionIds)).orderBy(asc(promotionEvents.eventId)) : [];
    const withPromotionContext = orders.map(order => {
      const siblings = order.sessionId === null ? [order] : orders.filter(candidate => candidate.sessionId === order.sessionId && candidate.canAccept);
      const siblingLines = siblings.flatMap(candidate => candidate.items.map(item => [candidate.qrOrderId,
        item.qrOrderItemId, item.menuId, item.qty, item.unitPrice]));
      const siblingMenus = new Set(siblingLines.map(line => Number(line[2])));
      const context = [order.sessionId, siblingLines,
        menuContext.filter(row => siblingMenus.has(Number(row.menuId))),
        ruleContext.filter(row => siblingMenus.has(Number(row.menuId))),
        order.sessionId === null ? [] : eventContext.filter(row => row.sessionId === order.sessionId),
        Math.floor(Date.now() / 60_000)];
      return { ...order, promotionContextSignature: createHash("sha256").update(JSON.stringify(context)).digest("hex") };
    });
    return Response.json({ success: true, orders: withPromotionContext }, { headers });
  } catch {
    return Response.json({ success: false, message: "QR 주문 대기 목록을 불러오지 못했습니다." }, { status: 503 });
  }
}

export async function PATCH(request: Request) {
  const staff = await getCurrentStaff() ?? await getCurrentHosStaff();
  if (!staff) return Response.json({ success: false }, { status: 401 });
  const body = await request.json().catch(() => null) as { qrOrderId?: unknown; action?: unknown; edit?: unknown } | null;
  const id = Number(body?.qrOrderId);
  if (!Number.isSafeInteger(id) || id <= 0 || (body?.action !== "ACCEPT" && body?.action !== "REJECT")) return Response.json({ success: false }, { status: 400 });
  const edit = body.action === "ACCEPT" ? parseQrApprovalEdit(body.edit) : null;
  if (edit === undefined) return Response.json({ success: false, message: "수정 내용을 확인해 주세요." }, { status: 400 });
  try {
    const result = await db.transaction(async tx => {
      const [order] = await tx.select({ qrOrderId: qrOrders.qrOrderId, status: qrOrders.status, qrSessionId: qrOrders.qrSessionId,
        submittedTotal: qrOrders.totalAmount, visitorAdultCount: qrOrders.visitorAdultCount, visitorChildCount: qrOrders.visitorChildCount })
        .from(qrOrders).where(eq(qrOrders.qrOrderId, id)).for("update").limit(1);
      if (!order || !canProcessQrOrder(order.status)) return { kind: "CONFLICT" as const };
      const now = new Date();
      if (body.action === "REJECT") {
        const [candidate] = await tx.select().from(qrTableOrderClaims)
          .where(eq(qrTableOrderClaims.firstQrOrderId, id)).limit(1);
        if (candidate) await tx.select({ tableId: diningTables.tableId }).from(diningTables)
          .where(eq(diningTables.tableId, candidate.tableId)).for("update").limit(1);
        await tx.update(qrOrders).set({ status: "REJECTED", rejectedAt: now }).where(and(eq(qrOrders.qrOrderId, id), eq(qrOrders.status, "PENDING")));
        if (candidate && !await releasePendingQrTableOrderClaim(tx, { tableId: Number(candidate.tableId),
          representativeQrSessionId: Number(candidate.representativeQrSessionId), firstQrOrderId: id }))
          throw new Error("QR_REPRESENTATIVE_RELEASE_FAILED");
        return { kind: "REJECTED" as const };
      }
      const [snapshot] = await tx.select({ sessionId: qrSessions.sessionId, qrTableId: qrSessions.tableId, status: qrSessions.status })
        .from(qrSessions).where(eq(qrSessions.qrSessionId, order.qrSessionId)).limit(1);
      if (!snapshot || snapshot.status !== "ACTIVE") return { kind: "CLOSED" as const };
      const snapshotTableId = snapshot.sessionId
        ? (await tx.select({ tableId: tableSessions.tableId }).from(tableSessions).where(eq(tableSessions.sessionId, snapshot.sessionId)).limit(1))[0]?.tableId
        : snapshot.qrTableId;
      const tableId = Number(snapshotTableId);
      if (!Number.isSafeInteger(tableId) || tableId <= 0) return { kind: "CLOSED" as const };
      const readOpenSessions = () => tx.select({ sessionId: tableSessions.sessionId, tableId: tableSessions.tableId, openedAt: tableSessions.openedAt,
        personCount: tableSessions.personCount, babyCount: tableSessions.babyCount, peopleCountSource: tableSessions.peopleCountSource })
        .from(tableSessions).where(and(eq(tableSessions.tableId, tableId), eq(tableSessions.sessionKind, "DINE_IN"), eq(tableSessions.status, "OPEN")));
      // First-order approval can open a visit and need opening cash. Acquire the
      // business mutex before the table, in the same order as POS checkout.
      const mayOpenVisit = snapshot.sessionId === null && !(await readOpenSessions()).length;
      if (mayOpenVisit) await lockBusinessMutex(tx);
      const [table] = await tx.select({ tableId: diningTables.tableId }).from(diningTables)
        .where(and(eq(diningTables.tableId, tableId), eq(diningTables.isActive, 1))).for("update").limit(1);
      if (!table) return { kind: "CLOSED" as const };
      const openSessions = await readOpenSessions().for("update");
      if (openSessions.length > 1) return { kind: "SESSION_CONFLICT" as const };
      const [customer] = await tx.select({ qrSessionId: qrSessions.qrSessionId, sessionId: qrSessions.sessionId, tableId: qrSessions.tableId, status: qrSessions.status })
        .from(qrSessions).where(eq(qrSessions.qrSessionId, order.qrSessionId)).for("update").limit(1);
      if (!customer || customer.status !== "ACTIVE") return { kind: "CLOSED" as const };
      if (Number(customer.tableId) !== tableId) return { kind: "TABLE_MISMATCH" as const };
      const [expiry] = await tx.select({ expired: qrCustomerSessionExpiredSql(qrSessions.createdAt, qrSessions.sessionId) })
        .from(qrSessions).where(eq(qrSessions.qrSessionId, customer.qrSessionId)).limit(1);
      if (expiry?.expired) return { kind: "EXPIRED" as const };
      if (customer.sessionId !== null && !openSessions.some(session => Number(customer.sessionId) === Number(session.sessionId))) return { kind: "CLOSED" as const };
      const [activeQr] = await tx.select({ qrCodeId: qrCodes.qrCodeId }).from(qrTableLinks)
        .innerJoin(qrCodes, eq(qrCodes.qrCodeId, qrTableLinks.qrCodeId))
        .where(and(eq(qrTableLinks.tableId, tableId), eq(qrCodes.status, "IN_USE"), eq(qrCodes.targetType, "TABLE_ORDER"))).limit(1);
      if (!activeQr) return { kind: "QR_INVALID" as const };
      if (customer.sessionId === null && !canBindAcceptedQrOrderSession({ orderQrSessionId: Number(order.qrSessionId),
        customerQrSessionId: Number(customer.qrSessionId), candidateTableId: Number(customer.tableId), targetTableId: tableId,
        customerStatus: customer.status, customerExpired: Boolean(expiry?.expired) })) return { kind: "CLOSED" as const };
      if (openSessions.length === 0 && snapshot.sessionId === null) {
        if (!mayOpenVisit) return { kind: "SESSION_CONFLICT" as const };
        await ensureDailyOpeningCash(tx);
      }

      let sessionId = customer.sessionId === null ? Number(openSessions[0]?.sessionId ?? 0) : Number(customer.sessionId);

      const itemRows = await tx.select({ qrOrderItemId: qrOrderItems.qrOrderItemId, menuId: qrOrderItems.menuId, qty: qrOrderItems.qty, optionSnapshotVersion: qrOrderItems.optionSnapshotVersion })
        .from(qrOrderItems).where(eq(qrOrderItems.qrOrderId, id)).orderBy(asc(qrOrderItems.qrOrderItemId)).for("update");
      if (!itemRows.length) return { kind: "EMPTY" as const };
      const itemIds = itemRows.map(item => Number(item.qrOrderItemId));
      const optionRows = await tx.select({ qrOrderItemId: qrOrderItemOptions.qrOrderItemId, modifierOptionId: qrOrderItemOptions.modifierOptionId, optionName: qrOrderItemOptions.optionName, optionSnapshotJson: qrOrderItemOptions.optionSnapshotJson, unitPrice: qrOrderItemOptions.unitPrice, qty: qrOrderItemOptions.qty })
        .from(qrOrderItemOptions).where(inArray(qrOrderItemOptions.qrOrderItemId, itemIds)).for("update");
      if (optionRows.some(option => option.modifierOptionId === null)) return { kind: "STALE" as const };
      if (edit && !qrApprovalBaselineMatches(edit, { sessionId: customer.sessionId === null ? null : Number(customer.sessionId),
        visitorAdultCount: order.visitorAdultCount, visitorChildCount: order.visitorChildCount, totalAmount: String(order.submittedTotal),
        items: itemRows.map(item => ({ qrOrderItemId: Number(item.qrOrderItemId), qty: Number(item.qty) })) }))
        return { kind: "EDIT_CONFLICT" as const };
      const input: WaitOrderInputItem[] = itemRows.map(item => ({ menuId: Number(item.menuId), qty: Number(item.qty), optionSnapshotVersion: item.optionSnapshotVersion,
        options: optionRows.filter(option => Number(option.qrOrderItemId) === Number(item.qrOrderItemId))
          .map(option => ({ modifierOptionId: Number(option.modifierOptionId), optionName: option.optionName, unitPrice: option.unitPrice, qty: Number(option.qty),
            snapshot: option.optionSnapshotJson === null ? undefined : (() => { try { return JSON.parse(option.optionSnapshotJson); } catch { return {}; } })() })) }));
      const originalSnapshots = await buildWaitOrderSnapshots(tx, input);
      if (Math.abs(Number(originalSnapshots.total) - Number(order.submittedTotal)) >= 0.01) return { kind: "PRICE_CHANGED" as const };
      let snapshots = originalSnapshots;
      if (edit) {
        if (edit.quantities.length !== itemRows.length || itemRows.some(item => !edit.quantities.some(row => row.qrOrderItemId === Number(item.qrOrderItemId))))
          return { kind: "EDIT_CONFLICT" as const };
        if (!hasPositiveQrApprovalQuantity(edit)) return { kind: "EMPTY_EDIT" as const };
        const editedQtyByItemId = new Map(edit.quantities.map(row => [row.qrOrderItemId, row.qty]));
        const removedPot = originalSnapshots.snapshots.some((row, index) => row.menu.kdsKind === "POT" &&
          editedQtyByItemId.get(Number(itemRows[index].qrOrderItemId)) === 0);
        const remainingAddon = originalSnapshots.snapshots.some((row, index) => row.menu.kdsKind === "ADDON" &&
          (editedQtyByItemId.get(Number(itemRows[index].qrOrderItemId)) ?? 0) > 0);
        if (removedPot && remainingAddon) return { kind: "ORPHAN_ADDON" as const };
        // Resolve each edited row by its original item position, including repeated menu IDs.
        const editedByItem = itemRows.flatMap((item, index) => {
          const quantity = editedQtyByItemId.get(Number(item.qrOrderItemId))!;
          return quantity === 0 ? [] : [{ ...input[index], qty: quantity }];
        });
        snapshots = await buildWaitOrderSnapshots(tx, editedByItem);
        const recalculatedTotal = snapshots.snapshots.reduce((sum, row) => sum + Number(row.lineAmount), 0);
        if (Math.abs(recalculatedTotal - Number(snapshots.total)) >= 0.01) return { kind: "PRICE_MISMATCH" as const };
      }

      if (edit?.visitors) {
        const currentSession = openSessions[0] ?? null;
        const confirmed = edit.baseline.people.origin === "CONFIRMED";
        if (confirmed && (!currentSession || Number(currentSession.sessionId) !== Number(customer.sessionId) ||
          edit.baseline.people.adult !== Number(currentSession.personCount) ||
          edit.baseline.people.child !== Number(currentSession.babyCount))) return { kind: "EDIT_CONFLICT" as const };
        if (!confirmed && currentSession && (currentSession.peopleCountSource !== "UNSET" || Number(currentSession.personCount) !== 0 || Number(currentSession.babyCount) !== 0))
          return { kind: "EDIT_CONFLICT" as const };
      }

      if (sessionId === 0) {
        const [createdSession] = await tx.insert(tableSessions).values({ tableId, personCount: 0, babyCount: 0,
          status: "OPEN", openedByStaffId: staff.staffId, sessionKind: "DINE_IN", peopleCountSource: "UNSET" });
        sessionId = Number(createdSession.insertId);
      }
      if (edit?.visitors) {
        const updated = await tx.update(tableSessions).set({ personCount: edit.visitors.adult, babyCount: edit.visitors.child, peopleCountSource: "STAFF" })
          .where(and(eq(tableSessions.sessionId, sessionId), eq(tableSessions.tableId, tableId), eq(tableSessions.status, "OPEN")));
        if (updated[0].affectedRows !== 1) throw new Error("QR_ORDER_VISITOR_UPDATE_FAILED");
      } else if (order.visitorAdultCount !== null && order.visitorChildCount !== null &&
        Number.isInteger(order.visitorAdultCount) && Number.isInteger(order.visitorChildCount) &&
        order.visitorAdultCount >= 0 && order.visitorAdultCount <= 99 &&
        order.visitorChildCount >= 0 && order.visitorChildCount <= 99 &&
        order.visitorAdultCount + order.visitorChildCount > 0) {
        await tx.update(tableSessions).set({ personCount: order.visitorAdultCount, babyCount: order.visitorChildCount, peopleCountSource: "QR" })
          .where(and(eq(tableSessions.sessionId, sessionId), eq(tableSessions.tableId, tableId),
            eq(tableSessions.status, "OPEN"), eq(tableSessions.peopleCountSource, "UNSET")));
      }
      const acceptedOrderId = await insertWaitOrderAsPosOrder(tx, sessionId, staff.staffId, snapshots.snapshots, snapshots.total);
      const accepted = await tx.update(qrOrders).set({ status: "ACCEPTED", acceptedOrderId, acceptedAt: now, acceptedByStaffId: staff.staffId })
        .where(and(eq(qrOrders.qrOrderId, id), eq(qrOrders.status, "PENDING")));
      if (accepted[0].affectedRows !== 1) throw new Error("QR_ORDER_ACCEPT_FAILED");
      const bound = await tx.update(qrSessions).set({ sessionId, tableId, lastActiveAt: now,
        accessGrantSource: "ORDER_APPROVED", accessGrantQrOrderId: id, accessGrantInviteId: null, accessGrantedAt: now })
        .where(and(eq(qrSessions.qrSessionId, customer.qrSessionId), eq(qrSessions.status, "ACTIVE"),
          or(isNull(qrSessions.sessionId), eq(qrSessions.sessionId, sessionId))));
      if (bound[0].affectedRows !== 1) throw new Error("QR_SESSION_BIND_FAILED");
      const [candidate] = await tx.select().from(qrTableOrderClaims)
        .where(eq(qrTableOrderClaims.firstQrOrderId, id)).limit(1);
      if (candidate) {
        if (candidate.tableSessionId !== null && Number(candidate.tableSessionId) !== sessionId)
          throw new Error("QR_REPRESENTATIVE_SESSION_CHANGED");
        if (candidate.tableSessionId === null && openSessions[0] &&
          openSessions[0].openedAt.getTime() > candidate.claimedAt.getTime())
          throw new Error("QR_REPRESENTATIVE_SESSION_CHANGED");
        const confirmation = await confirmQrTableOrderClaim(tx, { tableId: Number(candidate.tableId),
          representativeQrSessionId: Number(candidate.representativeQrSessionId), firstQrOrderId: id }, sessionId);
        if (confirmation !== "CONFIRMED" && confirmation !== "EXISTING") throw new Error("QR_REPRESENTATIVE_CONFIRM_FAILED");
      }
      return { kind: "ACCEPTED" as const, acceptedOrderId };
    }, { isolationLevel: "read committed" });
    if (result.kind === "REJECTED" || result.kind === "ACCEPTED") return Response.json({ success: true, acceptedOrderId: result.kind === "ACCEPTED" ? result.acceptedOrderId : null });
    const message = result.kind === "CLOSED" ? "고객 세션이 만료되었거나 테이블 이용이 종료되었습니다."
      : result.kind === "EXPIRED" ? "고객 QR 세션이 6시간 만료되어 승인할 수 없습니다. 주문은 대기 상태로 보존됩니다."
        : result.kind === "TABLE_MISMATCH" ? "주문과 고객 세션의 테이블 정보가 달라 승인할 수 없습니다. 주문은 보존됩니다."
      : result.kind === "QR_INVALID" ? "QR이 폐기되었거나 테이블 연결이 변경되었습니다."
        : result.kind === "SESSION_CONFLICT" ? "테이블 이용 세션이 중복되어 승인을 중단했습니다. 주문은 대기 상태로 보존됩니다."
          : result.kind === "EDIT_CONFLICT" ? "주문 또는 방문 인원이 수정 중 변경되었습니다. 최신 정보를 다시 조회해 주세요."
            : result.kind === "EMPTY_EDIT" ? "전체 품목 수량이 0이어서 승인할 수 없습니다."
              : result.kind === "ORPHAN_ADDON" ? "찌개를 제거하려면 연결된 찌개첨가 메뉴도 함께 제거해 주세요."
              : result.kind === "PRICE_MISMATCH" ? "수정 주문 금액을 다시 계산하지 못해 승인하지 않았습니다."
                : result.kind === "PRICE_CHANGED" ? "등록 이후 가격이 변경되어 승인하지 않았습니다. 새 가격을 고객에게 확인해 주세요."
            : result.kind === "STALE" ? "메뉴 또는 옵션 설정이 변경되어 다시 확인해야 합니다." : "이 QR 주문을 처리할 수 없습니다.";
    return Response.json({ success: false, message }, { status: result.kind === "CONFLICT" || result.kind === "PRICE_CHANGED" || result.kind === "SESSION_CONFLICT" ? 409 : 422 });
  } catch (error) {
    if (error instanceof DailyOpeningRequiredError) return Response.json({ success: false, openingRequired: true, message: error.message }, { status: 428 });
    return Response.json({ success: false, message: "QR 주문 처리에 실패했습니다." }, { status: 503 });
  }
}
