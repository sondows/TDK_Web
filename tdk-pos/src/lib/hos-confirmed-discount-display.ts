export type HosConfirmedDiscounts = {
  byItem: Array<{ eventId: number | null; orderId: number; orderItemId: number; menuId: number | null; name: string; amount: number }>;
  unassigned: Array<{ promotionId: number; name: string; amount: number }>;
  sessionDiscounts: Array<{ id: number; sessionId: number; name: string; amount: number }>;
};
export type HosConfirmedAmounts = { subtotal: number; promotionDiscount: number; sessionDiscountTotal: number; totalDiscount: number; finalTotal: number };

export function validHosConfirmedAmounts(amounts: HosConfirmedAmounts | null | undefined): amounts is HosConfirmedAmounts {
  return !!amounts && [amounts.subtotal, amounts.promotionDiscount, amounts.sessionDiscountTotal, amounts.totalDiscount, amounts.finalTotal]
    .every(value => Number.isSafeInteger(value) && value >= 0) &&
    amounts.promotionDiscount + amounts.sessionDiscountTotal === amounts.totalDiscount && amounts.finalTotal <= amounts.subtotal;
}

export function canShowHosConfirmedDiscounts(discounts: HosConfirmedDiscounts | undefined, amounts: HosConfirmedAmounts | undefined, promotionDiscount: number,
  items: ReadonlyMap<number, { orderId: number; menuId: number | null }>, cancelMode: boolean) {
  if (cancelMode || !discounts || !validHosConfirmedAmounts(amounts) || amounts.promotionDiscount !== promotionDiscount ||
    !Array.isArray(discounts.byItem) || !Array.isArray(discounts.unassigned) || !Array.isArray(discounts.sessionDiscounts)) return false;
  const lines = [...discounts.byItem, ...discounts.unassigned];
  const eventIds = discounts.byItem.flatMap(line => line.eventId == null ? [] : [line.eventId]);
  const sessionIds = discounts.sessionDiscounts.map(line => line.id);
  return discounts.byItem.every(line => items.get(line.orderItemId)?.orderId === line.orderId &&
      items.get(line.orderItemId)?.menuId === line.menuId) &&
    new Set(eventIds).size === eventIds.length && new Set(sessionIds).size === sessionIds.length &&
    [...lines, ...discounts.sessionDiscounts].every(line => Number.isSafeInteger(line.amount) && line.amount > 0) &&
    lines.reduce((sum, line) => sum + line.amount, 0) === amounts.promotionDiscount &&
    discounts.sessionDiscounts.reduce((sum, line) => sum + line.amount, 0) === amounts.sessionDiscountTotal;
}
