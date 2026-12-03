export type AppliedPromotionRule = {
  name: string;
  discount: number;
};

/** Formats only positive, server-confirmed promotion discounts for POS detail rows. */
export function posPromotionDiscountLabels(rules: readonly AppliedPromotionRule[]) {
  const labels = new Set<string>();
  for (const rule of rules) {
    const name = rule.name.trim();
    if (!name || !Number.isFinite(rule.discount) || rule.discount <= 0) continue;
    labels.add(name.endsWith("행사 할인") ? name : `${name} 행사 할인`);
  }
  return [...labels];
}
