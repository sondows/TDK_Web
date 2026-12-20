import type { PromotionNameTranslations } from "@/lib/promotion-name-localization";

export type QrConfirmedPromotion = {
  name: string;
  nameTranslations?: PromotionNameTranslations;
  promotionId: number;
  revision: number;
  amount: number;
  orderId: number | null;
  orderItemIds: number[];
};

type DisplayRow = { orderItemIds: number[] };

export function mapConfirmedPromotions(rows: DisplayRow[], promotions: QrConfirmedPromotion[], aggregate: boolean) {
  const byRow = new Map<number, QrConfirmedPromotion[]>();
  const unassigned: QrConfirmedPromotion[] = [];
  for (const promotion of promotions) {
    const matching = rows.flatMap((row, index) =>
      promotion.orderItemIds.some(id => row.orderItemIds.includes(id)) ? [index] : []);
    const multipleOrders = aggregate && promotions.some(other => other !== promotion &&
      other.promotionId === promotion.promotionId && other.revision === promotion.revision &&
      other.orderId !== promotion.orderId);
    if (promotion.orderId === null || promotion.orderItemIds.length !== 1 || matching.length !== 1 || multipleOrders) {
      unassigned.push(promotion);
      continue;
    }
    const index = matching[0];
    byRow.set(index, [...(byRow.get(index) ?? []), promotion]);
  }
  return { byRow, unassigned };
}
