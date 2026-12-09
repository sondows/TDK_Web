import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { diningTables, tableSessions } from "@/db/schema";
import { getCurrentStaff } from "@/lib/auth";
import { OrderValidationError, parseRequestedItems, validatePosOrderItems } from "@/lib/pos-order-validation";
import { previewOrderPromotions } from "@/lib/promotion-store";
import { mapQrPromotionDiscounts } from "@/lib/qr-promotion-preview-model";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!await getCurrentStaff()) return Response.json({ success: false }, { status: 401 });
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > 32768) return Response.json({ success: false }, { status: 413 });
  let body: { tableId?: unknown; sessionId?: unknown; items?: unknown };
  try { body = JSON.parse(raw); } catch { return Response.json({ success: false }, { status: 400 }); }
  const tableId = Number(body?.tableId);
  const sessionId = body?.sessionId === null ? null : Number(body?.sessionId);
  const items = parseRequestedItems(body?.items);
  if (!Number.isSafeInteger(tableId) || tableId <= 0 || (sessionId !== null && (!Number.isSafeInteger(sessionId) || sessionId <= 0)) || !items)
    return Response.json({ success: false }, { status: 400 });
  try {
    const result = await db.transaction(async tx => {
      const [table] = await tx.select({ id: diningTables.tableId }).from(diningTables)
        .where(and(eq(diningTables.tableId, tableId), eq(diningTables.isActive, 1))).limit(1);
      const sessions = await tx.select({ id: tableSessions.sessionId }).from(tableSessions)
        .where(and(eq(tableSessions.tableId, tableId), eq(tableSessions.status, "OPEN"))).limit(2);
      if (!table || sessions.length > 1 || (sessionId === null ? sessions.length !== 0 : sessions.length !== 1 || sessions[0].id !== sessionId))
        throw new OrderValidationError("테이블 또는 이용 회차가 변경되었습니다.");
      const { snapshots, totalAmount } = await validatePosOrderItems(tx, items);
      const sales = snapshots.filter(item => !item.isComplimentary).map(item => ({ menuId: item.menu.menuId, quantity: item.qty, unitPrice: Number(item.unitPrice) }));
      const preview = await previewOrderPromotions(tx, sessionId, sales);
      const discounts = preview.filter(line => line.additionalDiscount > 0).map(line => ({ promotionId: line.promotionId, menuId: line.menuId,
        name: line.name, unitPrice: line.unitPrice, amount: line.additionalDiscount }));
      const mapped = mapQrPromotionDiscounts(snapshots.map((item, index) => ({ menuId: item.menu.menuId, unitPrice: Number(item.unitPrice), cartIndex: index })), discounts);
      const discount = discounts.reduce((sum, item) => sum + item.amount, 0);
      const subtotal = Number(totalAmount);
      return { subtotal, discount, expectedTotal: Math.max(0, subtotal - discount), discounts,
        byLine: Object.fromEntries(mapped.byLine), unassigned: mapped.unassigned };
    }, { isolationLevel: "repeatable read", accessMode: "read only" });
    return Response.json({ success: true, ...result }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof OrderValidationError) return Response.json({ success: false, message: error.message }, { status: 400 });
    console.error("POS promotion preview failed", { name: error instanceof Error ? error.name : "UnknownError" });
    return Response.json({ success: false }, { status: 503 });
  }
}
