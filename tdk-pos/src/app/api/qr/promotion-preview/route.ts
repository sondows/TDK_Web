import { db } from "@/db";
import { resolveQrOrderRequest } from "@/lib/qr-order-auth";
import { isSameOriginQrRequest } from "@/lib/qr-visit-session";
import { loadQrMenuCatalog } from "@/lib/qr-menu-catalog";
import { enrichQrCatalog, qrWaitCartTotal, validateQrWaitCart } from "@/lib/qr-wait-order-data";
import { findOpenPromotionSession, previewOrderPromotions, publicPromotionRules } from "@/lib/promotion-store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOriginQrRequest(request)) return Response.json({ success: false }, { status: 403 });
  try {
    const length = Number(request.headers.get("content-length") ?? 0);
    if (length > 32768) return Response.json({ success: false }, { status: 413 });
    const raw = await request.text();
    if (new TextEncoder().encode(raw).length > 32768) return Response.json({ success: false }, { status: 413 });
    let body: { mode?: unknown; cart?: unknown } | null;
    try { body = JSON.parse(raw); } catch { return Response.json({ success: false }, { status: 400 }); }
    if (!body || !["entrance", "table"].includes(String(body.mode))) return Response.json({ success: false }, { status: 400 });
    const member = body.mode === "table" ? await resolveQrOrderRequest(request, false) : null;
    if (body.mode === "table" && !member) return Response.json({ success: false }, { status: 401 });
    const catalog = enrichQrCatalog(await loadQrMenuCatalog());
    const lines = validateQrWaitCart(body.cart, catalog);
    if (!lines?.length) return Response.json({ success: false }, { status: 400 });
    const subtotal = qrWaitCartTotal(lines);
    if (!Number.isSafeInteger(Math.round(subtotal * 100)) || subtotal < 0) return Response.json({ success: false }, { status: 400 });
    const result = await db.transaction(async tx => {
      const sessionId = member?.canViewOrders && member.sessionId !== null
        ? await findOpenPromotionSession(tx, member.tableId, member.sessionId) : null;
      const sales = lines.map(({ line, unitPrice }) => ({ menuId: line.menuId, quantity: line.qty, unitPrice }));
      const [rules, preview] = await Promise.all([
        publicPromotionRules(tx, sales.map(item => item.menuId)), previewOrderPromotions(tx, sessionId, sales),
      ]);
      return { rules, discounts: preview.filter(item => item.additionalDiscount > 0).map(item => ({
        promotionId: item.promotionId, menuId: item.menuId, name: item.name, unitPrice: item.unitPrice,
        scope: "menu_price" as const, amount: item.additionalDiscount,
      })) };
    }, { isolationLevel: "repeatable read", accessMode: "read only" });
    const discount = result.discounts.reduce((sum, item) => sum + item.amount, 0);
    return Response.json({ success: true, subtotal, discount, expectedTotal: Math.max(0, subtotal - discount), ...result },
      { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("QR promotion preview failed", { name: error instanceof Error ? error.name : "UnknownError" });
    return Response.json({ success: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
