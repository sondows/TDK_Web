import { and, eq, inArray, sql } from "drizzle-orm";

import { db } from "@/db";
import {
  diningTables,
  orderItemCancellations,
  orderItemOptions,
  orderItems,
  orders,
  partyGroups,
  tableSessionMerges,
  tableSessions,
} from "@/db/schema";
import { getCurrentStaff } from "@/lib/auth";
import { getPosLoginMode } from "@/lib/pos-login-mode";
import { DailyOpeningRequiredError, ensureDailyOpeningCash } from "@/lib/daily-opening-cash";
import { syncRiceOrderItemStock } from "@/lib/rice-stock";
import { createPartyGroup, preparePartyMembershipChange } from "@/lib/party-group-store";
import { lockOrderMenus, recordOrderPromotions } from "@/lib/promotion-store";

const CENTS = BigInt(100);

function cents(value: string) {
  const match = /^(-?\d+)(?:\.(\d{1,2}))?$/.exec(value);
  if (!match) throw new Error("INVALID_DECIMAL");
  return BigInt(match[1]) * CENTS + BigInt((match[2] ?? "").padEnd(2, "0"));
}

function decimal(value: bigint) {
  const sign = value < 0 ? "-" : "";
  const amount = value < 0 ? -value : value;
  return sign + (amount / CENTS).toString() + "." + (amount % CENTS).toString().padStart(2, "0");
}

function destinationTableIds(value: unknown) {
  if (!Array.isArray(value) || value.length === 0 || value.length > 20) return null;
  const ids = [...new Set(value.map(Number))];
  return ids.length === value.length && ids.every(id => Number.isInteger(id) && id > 0) ? ids : null;
}

class CopyValidationError extends Error {
  constructor(message: string, readonly status = 409) {
    super(message);
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  try {
    const currentStaff = await getCurrentStaff();
    const sharedMode = await getPosLoginMode() === "SHARED";
    if (!currentStaff && !sharedMode) {
      return Response.json({ success: false, message: "로그인이 필요합니다." }, { status: 401 });
    }

    const { sessionId: rawSessionId } = await params;
    const sourceSessionId = Number(rawSessionId);
    const body = await request.json() as { destinationTableIds?: unknown };
    const destinations = destinationTableIds(body.destinationTableIds);
    if (!Number.isInteger(sourceSessionId) || sourceSessionId <= 0 || !destinations) {
      return Response.json({ success: false, message: "주문 복사 요청이 올바르지 않습니다." }, { status: 400 });
    }

    const result = await db.transaction(async tx => {
      await ensureDailyOpeningCash(tx);
      const [source] = await tx.select({
        sessionId: tableSessions.sessionId,
        tableId: tableSessions.tableId,
        groupId: tableSessions.groupId,
        personCount: tableSessions.personCount,
        babyCount: tableSessions.babyCount,
        tableNo: diningTables.tableNo,
      }).from(tableSessions).innerJoin(diningTables, eq(tableSessions.tableId, diningTables.tableId))
        .where(and(eq(tableSessions.sessionId, sourceSessionId), eq(tableSessions.status, "OPEN"))).limit(1);
      if (!source || source.tableId === null) throw new CopyValidationError("사용 중인 테이블을 선택해 주세요.");
      if (destinations.includes(source.tableId)) throw new CopyValidationError("원본 테이블은 복사 대상으로 선택할 수 없습니다.");

      const [lockedSource] = await tx.select({ groupId: tableSessions.groupId, tableId: tableSessions.tableId, status: tableSessions.status })
        .from(tableSessions).where(eq(tableSessions.sessionId, sourceSessionId)).for("update").limit(1);
      if (!lockedSource || lockedSource.status !== "OPEN" || lockedSource.groupId !== source.groupId || lockedSource.tableId !== source.tableId) {
        throw new CopyValidationError("일행 정보가 변경되었습니다. 다시 선택해 주세요.");
      }
      const sourceMerges = await tx.select({ mergeId: tableSessionMerges.mergeId }).from(tableSessionMerges)
        .where(and(eq(tableSessionMerges.status, "ACTIVE"), sql`(${tableSessionMerges.sourceSessionId} = ${sourceSessionId} OR ${tableSessionMerges.destinationSessionId} = ${sourceSessionId})`));
      if (sourceMerges.length) throw new CopyValidationError("합석 중인 테이블은 합석 분리 후 주문을 복사해 주세요.");

      const destinationRows = await tx.select({ tableId: diningTables.tableId, tableNo: diningTables.tableNo })
        .from(diningTables).where(and(inArray(diningTables.tableId, destinations), eq(diningTables.isActive, 1)));
      if (destinationRows.length !== destinations.length) throw new CopyValidationError("선택한 테이블을 찾을 수 없습니다.", 404);
      await tx.execute(sql`SELECT table_id FROM dining_tables WHERE ${inArray(diningTables.tableId, destinations)} FOR UPDATE`);

      const openDestinationSessions = await tx.select({ sessionId: tableSessions.sessionId, tableId: tableSessions.tableId })
        .from(tableSessions).where(and(inArray(tableSessions.tableId, destinations), eq(tableSessions.status, "OPEN")));
      if (openDestinationSessions.length) throw new CopyValidationError("테이블 상태가 변경되었습니다. 빈 테이블을 다시 선택해 주세요.");

      const sourceOrders = await tx.select({ orderId: orders.orderId, status: orders.status })
        .from(orders).where(eq(orders.sessionId, sourceSessionId));
      const eligibleOrderIds = sourceOrders.filter(order => order.status === "OPEN" || order.status === "ACCEPTED").map(order => order.orderId);
      const sourceItems = eligibleOrderIds.length ? await tx.select({
        orderItemId: orderItems.orderItemId, orderId: orderItems.orderId, menuId: orderItems.menuId,
        parentOrderItemId: orderItems.parentOrderItemId, actualComponentQty: orderItems.actualComponentQty,
        itemName: orderItems.itemName, qty: orderItems.qty, unitPrice: orderItems.unitPrice,
        prepStationId: orderItems.prepStationId, itemType: orderItems.itemType, status: orderItems.status, printOnReceipt: orderItems.printOnReceipt, note: orderItems.note,
      }).from(orderItems).where(inArray(orderItems.orderId, eligibleOrderIds)).orderBy(orderItems.orderItemId) : [];
      const cancellationRows = sourceItems.length ? await tx.select({ orderItemId: orderItemCancellations.orderItemId, cancelledQty: orderItemCancellations.cancelledQty })
        .from(orderItemCancellations).where(inArray(orderItemCancellations.orderItemId, sourceItems.map(item => item.orderItemId))) : [];
      const cancelledByItem = new Map<number, number>();
      cancellationRows.forEach(row => cancelledByItem.set(row.orderItemId, (cancelledByItem.get(row.orderItemId) ?? 0) + row.cancelledQty));
      const effectiveItems = sourceItems.map(item => ({ ...item, effectiveQty: Math.max(0, (item.actualComponentQty ?? item.qty) - (cancelledByItem.get(item.orderItemId) ?? 0)) }))
        .filter(item => item.status !== "CANCELLED" ? item.itemType === "COMPONENT" || item.effectiveQty > 0 : item.itemType === "COMPONENT" && item.effectiveQty === 0);
      if (!effectiveItems.length) throw new CopyValidationError("복사할 주문이 없습니다.");

      const sourceOptions = await tx.select({
        orderItemId: orderItemOptions.orderItemId, modifierOptionId: orderItemOptions.modifierOptionId,
        optionName: orderItemOptions.optionName, qty: orderItemOptions.qty, unitPrice: orderItemOptions.unitPrice, totalAmount: orderItemOptions.totalAmount,
      }).from(orderItemOptions).where(inArray(orderItemOptions.orderItemId, effectiveItems.map(item => item.orderItemId)));
      const optionsByItem = new Map<number, typeof sourceOptions>();
      sourceOptions.forEach(option => optionsByItem.set(option.orderItemId, [...(optionsByItem.get(option.orderItemId) ?? []), option]));

      let groupId = source.groupId;
      const memberIds = groupId === null ? [sourceSessionId] : (await tx.select({ id: tableSessions.sessionId })
        .from(tableSessions).where(and(eq(tableSessions.groupId, groupId), eq(tableSessions.status, "OPEN")))).map(row => row.id);
      if (!await preparePartyMembershipChange(tx, memberIds)) {
        throw new CopyValidationError("일행에 승인된 결제가 있습니다. 기존 결제를 취소한 뒤 주문을 복사해 주세요.");
      }
      if (groupId === null) {
        groupId = await createPartyGroup(tx, currentStaff?.staffId ?? null);
        await tx.update(tableSessions).set({ groupId }).where(and(eq(tableSessions.sessionId, sourceSessionId), eq(tableSessions.status, "OPEN")));
      } else {
        const [group] = await tx.select({ groupId: partyGroups.groupId }).from(partyGroups)
          .where(and(eq(partyGroups.groupId, groupId), eq(partyGroups.status, "ACTIVE"))).for("update").limit(1);
        if (!group) throw new CopyValidationError("일행 정보가 변경되었습니다. 다시 선택해 주세요.");
      }

      const totalCents = effectiveItems.reduce((sum, item) => sum + (item.itemType === "SERVICE" ? BigInt(0) : cents(item.unitPrice) * BigInt(item.effectiveQty)), BigInt(0));
      const totalAmount = decimal(totalCents);
      const tableNoById = new Map(destinationRows.map(table => [table.tableId, table.tableNo]));
      await lockOrderMenus(tx, [...new Set(effectiveItems.map(item => item.menuId))]);
      const promotionMenuIds = effectiveItems.filter(item => item.itemType === "NORMAL").map(item => item.menuId);

      for (const destinationTableId of destinations) {
        const [sessionInsert] = await tx.insert(tableSessions).values({
          tableId: destinationTableId,
          groupId,
          personCount: source.personCount,
          babyCount: source.babyCount,
          status: "OPEN",
          openedByStaffId: currentStaff?.staffId ?? null,
        });
        const destinationSessionId = Number(sessionInsert.insertId);
        const [orderInsert] = await tx.insert(orders).values({
          sessionId: destinationSessionId,
          orderType: "POS",
          status: "ACCEPTED",
          subtotalAmount: totalAmount,
          discountAmount: "0.00",
          totalAmount,
          createdByStaffId: currentStaff?.staffId ?? null,
          acceptedByStaffId: currentStaff?.staffId ?? null,
          acceptedAt: new Date(),
        });
        const destinationOrderId = Number(orderInsert.insertId);
        const copiedItemIds = new Map<number, number>();
        for (const item of effectiveItems) {
          const copiedParentId = item.parentOrderItemId === null ? null : copiedItemIds.get(item.parentOrderItemId);
          if (item.parentOrderItemId !== null && copiedParentId === undefined) continue;
          const itemTotal = decimal(item.itemType === "SERVICE" ? BigInt(0) : cents(item.unitPrice) * BigInt(item.effectiveQty));
          const [itemInsert] = await tx.insert(orderItems).values({
            orderId: destinationOrderId,
            parentOrderItemId: copiedParentId ?? null,
            menuId: item.menuId,
            itemName: item.itemName,
            qty: item.itemType === "COMPONENT" ? Math.max(1, item.effectiveQty) : item.effectiveQty,
            actualComponentQty: item.itemType === "COMPONENT" ? item.effectiveQty : null,
            unitPrice: item.unitPrice,
            discountAmount: "0.00",
            totalAmount: itemTotal,
            prepStationId: item.prepStationId,
            itemType: item.itemType,
            status: "ORDERED",
            printOnReceipt: item.printOnReceipt,
            note: item.note,
          });
          const destinationItemId = Number(itemInsert.insertId);
          await syncRiceOrderItemStock(tx, destinationItemId, item.menuId, item.effectiveQty, currentStaff?.staffId ?? null, true);
          copiedItemIds.set(item.orderItemId, destinationItemId);
          const options = optionsByItem.get(item.orderItemId) ?? [];
          if (options.length) await tx.insert(orderItemOptions).values(options.map(option => ({
            orderItemId: destinationItemId,
            modifierOptionId: option.modifierOptionId,
            optionName: option.optionName,
            qty: option.qty,
            unitPrice: option.unitPrice,
            totalAmount: option.totalAmount,
          })));
        }
        await recordOrderPromotions(tx, destinationSessionId, destinationOrderId, promotionMenuIds);
      }

      return { sourceTableNo: source.tableNo, destinationTableNos: destinations.map(id => tableNoById.get(id) ?? String(id)) };
    }, { isolationLevel: "read committed" });

    return Response.json({ success: true, ...result });
  } catch (error) {
    if (error instanceof DailyOpeningRequiredError) return Response.json({ success: false, openingRequired: true, message: error.message }, { status: 428 });
    if (error instanceof CopyValidationError) return Response.json({ success: false, message: error.message }, { status: error.status });
    const failure = error as { code?: string; cause?: { code?: string } };
    const code = failure.cause?.code ?? failure.code;
    if (code === "ER_LOCK_DEADLOCK" || code === "ER_LOCK_WAIT_TIMEOUT") {
      return Response.json({ success: false, message: "일행 또는 결제가 변경되었습니다. 다시 확인해 주세요." }, { status: 409 });
    }
    console.error("order copy failed", error);
    return Response.json({ success: false, message: "주문 복사 처리에 실패했습니다." }, { status: 500 });
  }
}
