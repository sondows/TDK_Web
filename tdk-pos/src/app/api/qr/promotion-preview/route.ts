import { db } from "@/db";
import { tableSessions } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { resolveQrOrderRequest } from "@/lib/qr-order-auth";
import { isSameOriginQrRequest } from "@/lib/qr-visit-session";
import { loadQrMenuCatalog } from "@/lib/qr-menu-catalog";
import { enrichQrCatalog, qrWaitCartTotal, validateQrWaitCart } from "@/lib/qr-wait-order-data";
import { findOpenPromotionSession, previewOrderPromotions, publicPromotionRules } from "@/lib/promotion-store";
import { loadQrPromotionNames, withQrPromotionNames } from "@/lib/qr-promotion-names";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOriginQrRequest(request)) return Response.json({ success: false }, { status: 403 });
  try {
    const length = Number(request.headers.get("content-length") ?? 0);
    if (length > 32768) return Response.json({ success: false }, { status: 413 });
    const raw = await request.text();
    if (new TextEncoder().encode(raw).length > 32768) return Response.json({ success: false }, { status: 413 });
    let body: { mode?: unknown; cart?: unknown; context?: { tableId?: unknown; qrSessionId?: unknown; visitKey?: unknown } } | null;
    try { body = JSON.parse(raw); } catch { return Response.json({ success: false }, { status: 400 }); }
    if (!body || !["entrance", "table"].includes(String(body.mode))) return Response.json({ success: false }, { status: 400 });
    const member = body.mode === "table" ? await resolveQrOrderRequest(request, false) : null;
    if (body.mode === "table" && !member) return Response.json({ success: false }, { status: 401 });
    if (body.mode === "table" && body.context && (body.context.tableId !== member?.tableId || body.context.qrSessionId !== member?.qrSessionId || typeof body.context.visitKey !== "string")) {
      return Response.json({ success: false, code:"QR_CONTEXT_CHANGED" }, { status:409 });
    }
    const catalog = enrichQrCatalog(await loadQrMenuCatalog());
    const lines = validateQrWaitCart(body.cart, catalog);
    if (!lines?.length) return Response.json({ success: false }, { status: 400 });
    const subtotal = qrWaitCartTotal(lines);
    if (!Number.isSafeInteger(Math.round(subtotal * 100)) || subtotal < 0) return Response.json({ success: false }, { status: 400 });
    const result = await db.transaction(async tx => {
      if (member && body.context) {
        const visits = await tx.select({ id:tableSessions.sessionId }).from(tableSessions).where(and(eq(tableSessions.tableId, member.tableId), eq(tableSessions.status, "OPEN"), eq(tableSessions.sessionKind, "DINE_IN"))).limit(2);
        const visitKey = visits.length === 0 ? "new" : visits.length === 1 ? String(visits[0].id) : "conflict";
        if (visitKey !== body.context.visitKey || visitKey === "conflict") return null;
      }
      const sessionId = member?.canViewOrders && member.sessionId !== null
        ? await findOpenPromotionSession(tx, member.tableId, member.sessionId) : null;
      const sales = lines.map(({ line, unitPrice }) => ({ menuId: line.menuId, quantity: line.qty, unitPrice }));
      const [rules, preview] = await Promise.all([
        publicPromotionRules(tx, sales.map(item => item.menuId)), previewOrderPromotions(tx, sessionId, sales),
      ]);
      const discounts = preview.filter(item => item.additionalDiscount > 0).map(item => ({
        promotionId: item.promotionId, menuId: item.menuId, name: item.name, unitPrice: item.unitPrice,
        scope: "menu_price" as const, amount: item.additionalDiscount,
      }));
      const names = await loadQrPromotionNames(tx, [...rules, ...discounts].map(item => item.promotionId));
      return { rules: rules.map(item => withQrPromotionNames(item, names)), discounts: discounts.map(item => withQrPromotionNames(item, names)) };
    }, { isolationLevel: "repeatable read", accessMode: "read only" });
    if (!result) return Response.json({ success:false, code:"QR_CONTEXT_CHANGED" }, { status:409 });
    const discount = result.discounts.reduce((sum, item) => sum + item.amount, 0);
    return Response.json({ success: true, subtotal, discount, expectedTotal: Math.max(0, subtotal - discount), ...result },
      { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("QR promotion preview failed", { name: error instanceof Error ? error.name : "UnknownError" });
    return Response.json({ success: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
