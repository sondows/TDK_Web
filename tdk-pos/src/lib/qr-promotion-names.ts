import "server-only";
import { inArray } from "drizzle-orm";
import type { db } from "@/db";
import { promotions } from "@/db/schema";
import { parseStoredPromotionNameTranslations, type PromotionNameTranslations } from "@/lib/promotion-name-localization";

type Reader = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];
type Names = Map<number, { name: string; translations: PromotionNameTranslations }>;

/** Read display metadata separately from the discount rules and recorded snapshots. */
export async function loadQrPromotionNames(reader: Reader, ids: readonly number[]): Promise<Names> {
  const names: Names = new Map();
  if (!ids.length) return names;
  try {
    const rows = await reader.select({ id: promotions.promotionId, name: promotions.name, json: promotions.nameTranslationsJson })
      .from(promotions).where(inArray(promotions.promotionId, [...new Set(ids)]));
    for (const row of rows) {
      const translations = parseStoredPromotionNameTranslations(row.json);
      if (translations && Object.keys(translations).length) names.set(row.id, { name: row.name, translations });
    }
  } catch (error) {
    // A display-metadata failure must not prevent orders or discount previews.
    console.warn("QR promotion names unavailable", { code: (error as { code?: string }).code });
  }
  return names;
}

export function withQrPromotionNames<T extends { promotionId: number; name: string }>(item: T, names: Names): T & { nameTranslations?: PromotionNameTranslations } {
  const stored = names.get(item.promotionId);
  return stored?.name === item.name ? { ...item, nameTranslations: stored.translations } : item;
}
