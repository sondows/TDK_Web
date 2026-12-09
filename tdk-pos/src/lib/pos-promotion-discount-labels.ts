export type AppliedPromotionRule = {
  promotionId: number;
  name: string;
  discount: number;
};

/** Aggregate confirmed price buckets and sessions by promotion identity. */
export function posPromotionDiscountRows(rules: readonly AppliedPromotionRule[]) {
  const rows = new Map<number, { promotionId: number; name: string; amount: number }>();
  for (const rule of rules) {
    if (!rule.name.trim() || !Number.isFinite(rule.discount) || rule.discount <= 0) continue;
    const previous = rows.get(rule.promotionId);
    rows.set(rule.promotionId, { promotionId: rule.promotionId, name: previous?.name ?? rule.name,
      amount: (previous?.amount ?? 0) + rule.discount });
  }
  return [...rows.values()];
}
