export type PromotionRule = {
  id: number;
  revision: number;
  menuId: number;
  enabled: boolean;
  startsAt: string | null;
  endsAt: string | null;
  kind: "N_PLUS_M" | "AMOUNT" | "PERCENT" | "FIXED_PRICE";
  buyQuantity?: number;
  rewardQuantity?: number;
  value?: number;
};

export type PromotionLine = {
  itemId: number;
  orderId: number;
  sessionId: number;
  menuId: number;
  orderStatus: "OPEN" | "ACCEPTED" | "COMPLETED" | "CANCELLED";
  itemType: "NORMAL" | "SERVICE" | "COMPONENT";
  quantity: number;
  cancelledQuantity: number;
  unitPrice: number;
};

function whole(value: number, name: string, minimum = 0) {
  if (!Number.isSafeInteger(value) || value < minimum) throw new Error(`Invalid ${name}`);
  return value;
}

export function validatePromotionRule(rule: PromotionRule) {
  whole(rule.id, "promotion id", 1);
  whole(rule.revision, "revision", 1);
  whole(rule.menuId, "menu id", 1);
  if (typeof rule.enabled !== "boolean") throw new Error("Invalid enabled flag");
  for (const value of [rule.startsAt, rule.endsAt]) {
    if (value !== null && (!/(Z|[+-]\d\d:\d\d)$/.test(value) || Number.isNaN(Date.parse(value))))
      throw new Error("Promotion time requires an explicit timezone");
  }
  if (rule.startsAt && rule.endsAt && Date.parse(rule.startsAt) >= Date.parse(rule.endsAt))
    throw new Error("Invalid promotion period");
  if (rule.kind === "N_PLUS_M") {
    whole(rule.buyQuantity ?? NaN, "buy quantity", 1);
    whole(rule.rewardQuantity ?? NaN, "reward quantity", 1);
    whole((rule.buyQuantity ?? 0) + (rule.rewardQuantity ?? 0), "group quantity", 2);
  } else if (["AMOUNT", "PERCENT", "FIXED_PRICE"].includes(rule.kind)) {
    whole(rule.value ?? NaN, "discount value");
    if (rule.kind === "PERCENT" && (rule.value ?? 0) > 100) throw new Error("Invalid percentage");
  } else throw new Error("Invalid promotion type");
}

export function promotionActive(rule: PromotionRule, at: Date) {
  validatePromotionRule(rule);
  const time = at.getTime();
  if (!Number.isFinite(time)) throw new Error("Invalid evaluation time");
  return rule.enabled && (!rule.startsAt || time >= Date.parse(rule.startsAt)) &&
    (!rule.endsAt || time < Date.parse(rule.endsAt));
}

export function collectPromotionLines(lines: readonly PromotionLine[], sessionId: number, menuId: number) {
  whole(sessionId, "session id", 1);
  whole(menuId, "menu id", 1);
  const unique = new Map<number, PromotionLine>();
  for (const line of lines) {
    whole(line.itemId, "item id", 1);
    whole(line.orderId, "order id", 1);
    whole(line.quantity, "quantity");
    whole(line.cancelledQuantity, "cancelled quantity");
    whole(line.unitPrice, "unit price");
    if (line.cancelledQuantity > line.quantity) throw new Error("Cancellation exceeds quantity");
    const previous = unique.get(line.itemId);
    if (previous && JSON.stringify(previous) !== JSON.stringify(line)) throw new Error("Conflicting item snapshot");
    unique.set(line.itemId, line);
  }
  return [...unique.values()].filter(line => line.sessionId === sessionId && line.menuId === menuId &&
    line.itemType === "NORMAL" && ["ACCEPTED", "COMPLETED"].includes(line.orderStatus))
    .map(line => ({ ...line, effectiveQuantity: line.quantity - line.cancelledQuantity }));
}

export function calculatePromotion(rule: PromotionRule, lines: readonly PromotionLine[], sessionId: number,
  at: Date, previousDiscount: number, conflictingPromotion = false) {
  validatePromotionRule(rule);
  whole(previousDiscount, "previous discount");
  const items = collectPromotionLines(lines, sessionId, rule.menuId);
  const quantity = whole(items.reduce((sum, item) => sum + item.effectiveQuantity, 0), "total quantity");
  const gross = whole(items.reduce((sum, item) => sum + item.effectiveQuantity * item.unitPrice, 0), "gross amount");
  if (!promotionActive(rule, at) || conflictingPromotion) {
    return { applied: false, promotionId: rule.id, quantity, gross, discountedQuantity: 0,
      discount: previousDiscount, delta: 0, finalAmount: Math.max(0, gross - previousDiscount),
      reason: conflictingPromotion ? "CONFLICT" : "INACTIVE" } as const;
  }
  const priceGroups = items.map(item => ({ price: item.unitPrice, quantity: item.effectiveQuantity }))
    .sort((a, b) => a.price - b.price);
  let discountedQuantity = 0;
  let discount = 0;
  if (rule.kind === "N_PLUS_M") {
    discountedQuantity = Math.floor(quantity / (rule.buyQuantity! + rule.rewardQuantity!)) * rule.rewardQuantity!;
    let remaining = discountedQuantity;
    for (const group of priceGroups) {
      const count = Math.min(remaining, group.quantity);
      discount += group.price * count;
      remaining -= count;
    }
  } else {
    discountedQuantity = quantity;
    discount = priceGroups.reduce((sum, group) => {
      if (rule.kind === "AMOUNT") return sum + Math.min(group.price, rule.value!) * group.quantity;
      if (rule.kind === "PERCENT") return sum + Math.floor(group.price * rule.value! / 100) * group.quantity;
      return sum + Math.max(0, group.price - rule.value!) * group.quantity;
    }, 0);
  }
  whole(discount, "discount");
  return { applied: true, promotionId: rule.id, quantity, gross, discountedQuantity, discount,
    delta: discount - previousDiscount, finalAmount: gross - discount, reason: "APPLIED" } as const;
}
