import type { PendingCartItem } from "./pos-pending-cart";
import type { QrPromotionDiscount } from "./qr-promotion-preview-model";

export function posCartPromotionRequest(tableId: number, sessionId: number | null, cart: readonly PendingCartItem[]) {
  return { tableId, sessionId, items: cart.map(item => ({ menuId: item.menuId, qty: item.qty,
    isComplimentary: item.isComplimentary === true,
    options: (item.options ?? []).map(option => ({ modifierOptionId: option.modifierOptionId, qty: option.qty })),
    components: (item.components ?? []).map(component => ({ menuComponentId: component.menuComponentId, qty: component.qty })) })) };
}

export type PosCartPromotion = { subtotal: number; discount: number; expectedTotal: number;
  byLine: Record<string, QrPromotionDiscount[]>; unassigned: QrPromotionDiscount[] };

export function parsePosCartPromotion(value: unknown, itemCount: number): PosCartPromotion | null {
  if (!value || typeof value !== "object") return null;
  const result = value as Record<string, unknown>;
  const validDiscount = (value: unknown) => {
    if (!value || typeof value !== "object") return false;
    const line = value as Record<string, unknown>;
    return Number.isSafeInteger(line.promotionId) && Number.isSafeInteger(line.menuId) && typeof line.name === "string" &&
      typeof line.unitPrice === "number" && Number.isFinite(line.unitPrice) && typeof line.amount === "number" && Number.isFinite(line.amount) && line.amount > 0;
  };
  if (result.success !== true || ![result.subtotal, result.discount, result.expectedTotal].every(n => typeof n === "number" && Number.isFinite(n) && n >= 0) ||
    !result.byLine || typeof result.byLine !== "object" || Array.isArray(result.byLine) || !Array.isArray(result.unassigned) || !result.unassigned.every(validDiscount)) return null;
  const byLine = result.byLine as Record<string, unknown>;
  if (!Object.entries(byLine).every(([key, lines]) => /^(0|[1-9]\d*)$/.test(key) && Number(key) < itemCount && Array.isArray(lines) && lines.every(validDiscount))) return null;
  const amounts = [...Object.values(byLine).flatMap(lines => lines as QrPromotionDiscount[]), ...result.unassigned as QrPromotionDiscount[]];
  if (amounts.reduce((sum, line) => sum + line.amount, 0) !== result.discount ||
    Math.max(0, (result.subtotal as number) - (result.discount as number)) !== result.expectedTotal) return null;
  return result as PosCartPromotion;
}
