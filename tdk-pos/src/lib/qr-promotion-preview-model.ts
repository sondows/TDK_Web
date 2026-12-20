import type { PromotionNameTranslations } from "@/lib/promotion-name-localization";

export type QrPromotionDiscount = { promotionId: number; menuId: number; name: string; nameTranslations?: PromotionNameTranslations; unitPrice: number; amount: number };
export type QrApprovalPromotionPreviewLine = Omit<QrPromotionDiscount, "amount"> & { additionalDiscount: number };
export type QrApprovalPromotionSale = { menuId: number; quantity: number; unitPrice: number };

export function canRequestQrPromotionPreview(mode: "entrance" | "table", tableId: number | null, visitKey: string | null,
  sessionState: "checking" | "valid" | "invalid", cartLength: number, authBlocked = false) {
  if (cartLength <= 0) return false;
  if (mode === "entrance") return true;
  return !authBlocked && sessionState === "valid" && Number.isSafeInteger(tableId) && Number(tableId) > 0 && Boolean(visitKey && visitKey !== "conflict");
}

export async function previewIncrementalQrApprovalPromotions(
  preview: (sales: QrApprovalPromotionSale[]) => Promise<readonly QrApprovalPromotionPreviewLine[]>,
  priorSales: readonly QrApprovalPromotionSale[], currentSales: readonly QrApprovalPromotionSale[],
) {
  const before = await preview([...priorSales]);
  const after = await preview([...priorSales, ...currentSales]);
  const beforeByRule = new Map(before.map(line =>
    [`${line.promotionId}:${line.menuId}:${line.unitPrice}`, line.additionalDiscount]));
  return after.map(line => ({ ...line,
    additionalDiscount: Math.max(0, line.additionalDiscount - (beforeByRule.get(
      `${line.promotionId}:${line.menuId}:${line.unitPrice}`) ?? 0)),
  })).filter(line => line.additionalDiscount > 0);
}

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

export function mapQrApprovalPromotionDiscounts<T extends { menuId: number; unitPrice: number; cartIndex?: number }>(
  cart: readonly T[], preview: readonly QrApprovalPromotionPreviewLine[],
) {
  return mapQrPromotionDiscounts(cart, preview.map(line => ({ ...line, amount: line.additionalDiscount })));
}

export function qrPromotionRequestKey(mode: "entrance" | "table", tableId: number | null, visitKey: string | null, cart: unknown) {
  return JSON.stringify([mode, mode === "table" ? tableId : null, mode === "table" ? visitKey : null, cart]);
}
