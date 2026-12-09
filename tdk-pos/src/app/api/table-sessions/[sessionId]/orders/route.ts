import { createHash } from "node:crypto";
import { and, eq, like } from "drizzle-orm";

import { db } from "@/db";
import { orderItemOptions, orderItems, orders, tableSessions } from "@/db/schema";
import { getCurrentStaff } from "@/lib/auth";
import { getCurrentHosStaff } from "@/lib/hos-auth";
import { getPosLoginMode } from "@/lib/pos-login-mode";
import { syncRiceOrderItemStock } from "@/lib/rice-stock";
import { DailyOpeningRequiredError, ensureDailyOpeningCash } from "@/lib/daily-opening-cash";
import { centsToDecimal, decimalToCents, OrderValidationError, parseRequestedItems, validatePosOrderItems } from "@/lib/pos-order-validation";
import { lockOrderMenus, readSessionPromotionSummary, recordOrderPromotions } from "@/lib/promotion-store";

type Context = { params: Promise<{ sessionId: string }> };

export async function GET(_request: Request, { params }: Context) {
  const staff = await getCurrentStaff() ?? await getCurrentHosStaff();
  if (!staff && await getPosLoginMode() !== "SHARED") return Response.json({ success: false }, { status: 401 });
  const sessionId = Number((await params).sessionId);
  if (!Number.isSafeInteger(sessionId) || sessionId <= 0) return Response.json({ success: false }, { status: 400 });
  try {
    const promotion = await db.transaction(async tx => {
      const [session] = await tx.select({ id: tableSessions.sessionId }).from(tableSessions)
        .where(and(eq(tableSessions.sessionId, sessionId), eq(tableSessions.status, "OPEN"))).limit(1);
      return session ? readSessionPromotionSummary(tx, sessionId) : null;
    }, { isolationLevel: "repeatable read", accessMode: "read only" });
    return Response.json({ success: true, promotion }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ success: false }, { status: 503 });
  }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const posStaff = await getCurrentStaff();
    const hosStaff = posStaff ? null : await getCurrentHosStaff();
    const currentStaff = posStaff ?? hosStaff;
    const sharedMode = await getPosLoginMode() === "SHARED";
    if (!currentStaff && !sharedMode) return Response.json({ success: false, message: "로그인이 필요합니다." }, { status: 401 });

    const sessionId = Number((await params).sessionId);
    const body = await request.json().catch(() => null) as { items?: unknown; requestId?: unknown } | null;
    const requestedItems = parseRequestedItems(body?.items);
    if (!Number.isSafeInteger(sessionId) || sessionId <= 0 || !requestedItems) return Response.json({ success: false, message: "주문 요청이 올바르지 않습니다." }, { status: 400 });
    const requestId = body?.requestId;
    if (requestId !== undefined && (typeof requestId !== "string" || !/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(requestId)))
      return Response.json({ success: false, message: "주문 요청 번호가 올바르지 않습니다." }, { status: 400 });
    const marker = requestId && `tdk-order-request:${requestId.toLowerCase()}:`;
    // POS order headers reserve note for this marker. Customer notes live in qr_orders.
    const note = marker ? marker + createHash("sha256").update(JSON.stringify(requestedItems)).digest("hex") : undefined;

    const result = await db.transaction(async tx => {
      if (!hosStaff) await ensureDailyOpeningCash(tx);
      const [session] = await tx.select({ status: tableSessions.status }).from(tableSessions)
        .where(eq(tableSessions.sessionId, sessionId)).for("update").limit(1);
      if (session && marker) {
        const [existing] = await tx.select({ orderId: orders.orderId, note: orders.note }).from(orders)
          .where(and(eq(orders.sessionId, sessionId), like(orders.note, marker + "%"))).limit(1);
        if (existing) {
          if (existing.note !== note) throw new OrderValidationError("같은 요청 번호에 다른 주문이 제출되었습니다.");
          return { orderId: existing.orderId, duplicate: true };
        }
      }
      if (session?.status !== "OPEN") throw new OrderValidationError("테이블 세션이 종료되었거나 존재하지 않습니다.");

      const menuIds = [...new Set(requestedItems.map(item => item.menuId))];
      await lockOrderMenus(tx, menuIds);
      const { snapshots, totalAmount } = await validatePosOrderItems(tx, requestedItems);
      const [orderInsert] = await tx.insert(orders).values({
        sessionId,
        orderType: "POS",
        status: "ACCEPTED",
        subtotalAmount: totalAmount,
        discountAmount: "0.00",
        totalAmount,
        createdByStaffId: currentStaff?.staffId,
        acceptedByStaffId: currentStaff?.staffId,
        acceptedAt: currentStaff ? new Date() : null,
        note,
      });
      const orderId = Number(orderInsert.insertId);
      for (const snapshot of snapshots) {
        const [parent] = await tx.insert(orderItems).values({ orderId, menuId: snapshot.menu.menuId, itemName: snapshot.menu.posName, qty: snapshot.qty, unitPrice: snapshot.unitPrice, discountAmount: "0.00", totalAmount: snapshot.menuAmount, prepStationId: snapshot.menu.prepStationId, itemType: snapshot.isComplimentary ? "SERVICE" : "NORMAL", status: "ORDERED", printOnReceipt: 1 });
        const parentOrderItemId = Number(parent.insertId);
        if (snapshot.options.length) await tx.insert(orderItemOptions).values(snapshot.options.map(option => ({
          orderItemId: parentOrderItemId,
          modifierOptionId: option.modifierOptionId,
          optionName: option.optionName,
          qty: option.qty * snapshot.qty,
          unitPrice: snapshot.isComplimentary ? "0.00" : option.priceDelta,
          totalAmount: snapshot.isComplimentary ? "0.00" : centsToDecimal(decimalToCents(option.priceDelta) * BigInt(option.qty) * BigInt(snapshot.qty)),
        })));
        await syncRiceOrderItemStock(tx, parentOrderItemId, snapshot.menu.menuId, snapshot.qty, currentStaff?.staffId ?? null, true);
        for (const component of snapshot.components) {
          const [inserted] = await tx.insert(orderItems).values({ orderId, parentOrderItemId, menuId: component.componentMenuId, itemName: component.itemName, qty: Math.max(1, component.qty), actualComponentQty: component.qty, unitPrice: "0.00", discountAmount: "0.00", totalAmount: "0.00", prepStationId: component.prepStationId, itemType: "COMPONENT", status: "ORDERED", printOnReceipt: component.printOnReceipt });
          await syncRiceOrderItemStock(tx, Number(inserted.insertId), component.componentMenuId, component.qty, currentStaff?.staffId ?? null, true);
        }
      }
      await recordOrderPromotions(tx, sessionId, orderId,
        snapshots.filter(snapshot => !snapshot.isComplimentary).map(snapshot => snapshot.menu.menuId));
      return { orderId, duplicate: false };
    }, { isolationLevel: "read committed" });

    return Response.json({ success: true, ...result, message: "주문을 저장했습니다." });
  } catch (error) {
    if (error instanceof DailyOpeningRequiredError) return Response.json({ success: false, openingRequired: true, message: error.message }, { status: 428 });
    if (error instanceof OrderValidationError) return Response.json({ success: false, message: error.message }, { status: 409 });
    console.error("POS 주문 저장 오류:", error);
    return Response.json({ success: false, message: "주문 저장에 실패했습니다." }, { status: 500 });
  }
}
