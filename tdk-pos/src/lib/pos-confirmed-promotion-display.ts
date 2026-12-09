export type PosConfirmedRule = { promotionId: number; name: string; discount: number; unassignedAmount: number;
  allocations: Array<{ orderId: number; orderItemIds: number[]; amount: number }> };
export type PosDiscountLine = { promotionId: number; name: string; amount: number };

export function posConfirmedPromotionDisplay(rules: readonly PosConfirmedRule[], visibleItems: ReadonlyMap<number, number>) {
  const byItem = new Map<number, PosDiscountLine[]>();
  const unassigned: PosDiscountLine[] = [];
  for (const rule of rules) {
    if (!Number.isFinite(rule.discount) || rule.discount <= 0) continue;
    let remainder = rule.unassignedAmount;
    const allocations = rule.allocations ?? [];
    if (!Number.isFinite(remainder) || remainder < 0 || allocations.some(a => !Number.isFinite(a.amount) || a.amount <= 0) ||
      remainder + allocations.reduce((sum, a) => sum + a.amount, 0) !== rule.discount) {
      unassigned.push({ promotionId: rule.promotionId, name: rule.name, amount: rule.discount });
      continue;
    }
    for (const allocation of allocations) {
      const id = allocation.orderItemIds.length === 1 ? allocation.orderItemIds[0] : null;
      if (id === null || visibleItems.get(id) !== allocation.orderId) { remainder += allocation.amount; continue; }
      byItem.set(id, [...(byItem.get(id) ?? []), { promotionId: rule.promotionId, name: rule.name, amount: allocation.amount }]);
    }
    if (remainder > 0) unassigned.push({ promotionId: rule.promotionId, name: rule.name, amount: remainder });
  }
  return { byItem, unassigned };
}

export function combinePosDiscountLines(lines: readonly PosDiscountLine[]) {
  const grouped = new Map<number, PosDiscountLine>();
  for (const line of lines) {
    const old = grouped.get(line.promotionId);
    grouped.set(line.promotionId, { ...line, name: old?.name ?? line.name, amount: (old?.amount ?? 0) + line.amount });
  }
  return [...grouped.values()];
}
