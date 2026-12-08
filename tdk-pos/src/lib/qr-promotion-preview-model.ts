export type QrPromotionDiscount = { promotionId: number; menuId: number; name: string; unitPrice: number; amount: number };

export function mapQrPromotionDiscounts<T extends { menuId: number; unitPrice: number; cartIndex?: number }>(
  cart: readonly T[], discounts: readonly QrPromotionDiscount[],
) {
  const byLine = new Map<number, QrPromotionDiscount[]>();
  const unassigned: QrPromotionDiscount[] = [];
  for (const discount of discounts) {
    if (!Number.isFinite(discount.amount) || discount.amount <= 0) continue;
    const matching = cart.flatMap((line, index) => line.menuId === discount.menuId &&
      Math.round(line.unitPrice * 100) === Math.round(discount.unitPrice * 100) ? [line.cartIndex ?? index] : []);
    if (matching.length !== 1) {
      unassigned.push(discount);
      continue;
    }
    const index = matching[0];
    byLine.set(index, [...(byLine.get(index) ?? []), discount]);
  }
  return { byLine, unassigned };
}

export function qrPromotionRequestKey(mode: "entrance" | "table", tableId: number | null, visitKey: string | null, cart: unknown) {
  return JSON.stringify([mode, mode === "table" ? tableId : null, mode === "table" ? visitKey : null, cart]);
}
