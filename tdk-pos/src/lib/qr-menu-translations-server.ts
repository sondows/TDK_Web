import "server-only";
import { and, eq, inArray, or } from "drizzle-orm";
import { db } from "@/db";
import { menuLocalizationEntries, menuLocalizationSources, modifierGroups, modifierOptions, qrMenuDescriptions, qrMenuOriginItems, qrMenuOriginTranslations } from "@/db/schema";
import { MENU_TRANSLATION_LOCALES, selectMenuDescriptionSource, translationState, type MenuTranslationLocale } from "@/lib/menu-localization-model";
import type { QrMenuTranslations } from "@/lib/qr-menu-translations";
import { readForeignShortSources } from "@/lib/menu-localization";

type Catalog = { categories: Array<{ categoryId: number; name: string }>; menus: Array<{ menuId: number; name: string }>; modifierGroups: Array<{ modifierGroupId: number; modifierOptionId: number }> };

/** Bulk-read sources, compare hashes on the server, and return only verified display text. */
export async function loadQrMenuTranslations(catalog: Catalog): Promise<QrMenuTranslations> {
  const menuIds = catalog.menus.map(row => row.menuId);
  if (!menuIds.length) return {};
  const categoryIds = catalog.categories.map(row => row.categoryId);
  const groupIds = [...new Set(catalog.modifierGroups.map(row => row.modifierGroupId))];
  const optionIds = [...new Set(catalog.modifierGroups.map(row => row.modifierOptionId))];
  const [sources, descriptions, groups, options, origins] = await Promise.all([
    db.select().from(menuLocalizationSources).where(inArray(menuLocalizationSources.menuId, menuIds)),
    db.select().from(qrMenuDescriptions).where(and(inArray(qrMenuDescriptions.menuId, menuIds), eq(qrMenuDescriptions.localeCode, "ko"))),
    groupIds.length ? db.select().from(modifierGroups).where(inArray(modifierGroups.modifierGroupId, groupIds)) : [],
    optionIds.length ? db.select().from(modifierOptions).where(inArray(modifierOptions.modifierOptionId, optionIds)) : [],
    db.select({ menuId: qrMenuOriginItems.menuId, originId: qrMenuOriginItems.originId, ingredient: qrMenuOriginTranslations.ingredientName, origin: qrMenuOriginTranslations.originText, sortOrder: qrMenuOriginItems.sortOrder })
      .from(qrMenuOriginItems).innerJoin(qrMenuOriginTranslations, and(eq(qrMenuOriginItems.originId, qrMenuOriginTranslations.originId), eq(qrMenuOriginTranslations.localeCode, "ko")))
      .where(inArray(qrMenuOriginItems.menuId, menuIds)).orderBy(qrMenuOriginItems.sortOrder, qrMenuOriginItems.originId),
  ]);
  const shortSources = await readForeignShortSources();
  const originIds = origins.map(row => row.originId);
  const rows = await db.select().from(menuLocalizationEntries).where(or(
    inArray(menuLocalizationEntries.menuId, menuIds),
    ...(categoryIds.length ? [inArray(menuLocalizationEntries.categoryId, categoryIds)] : []),
    ...(groupIds.length ? [inArray(menuLocalizationEntries.modifierGroupId, groupIds)] : []),
    ...(optionIds.length ? [inArray(menuLocalizationEntries.modifierOptionId, optionIds)] : []),
    ...(originIds.length ? [inArray(menuLocalizationEntries.originId, originIds)] : []),
  ));
  const source = new Map<string, string | null | undefined>();
  for (const menu of catalog.menus) source.set(`M:${menu.menuId}:name`, menu.name);
  for (const category of catalog.categories) source.set(`C:${category.categoryId}:name`, category.name);
  for (const group of groups) source.set(`G:${group.modifierGroupId}:name`, group.posName);
  for (const option of options) { source.set(`O:${option.modifierOptionId}:name`, option.posName); source.set(`O:${option.modifierOptionId}:description`, option.qrDescription); }
  for (const description of descriptions) {
    source.set(`M:${description.menuId}:short`, selectMenuDescriptionSource(shortSources.rows.find(row=>row.menu_id===description.menuId)?.foreign_korean_short_description, description.shortDescription).text);
    source.set(`M:${description.menuId}:origin`, description.originDescription ?? origins.filter(row => row.menuId === description.menuId).map(row => `${row.ingredient}: ${row.origin}`).join("\n"));
    source.set(`M:${description.menuId}:detail`, selectMenuDescriptionSource(sources.find(row => row.menuId === description.menuId)?.foreignKoreanDescription, description.detailDescription).text);
  }
  for (const row of shortSources.rows) if (!source.has(`M:${row.menu_id}:short`)) source.set(`M:${row.menu_id}:short`, selectMenuDescriptionSource(row.foreign_korean_short_description, null).text);
  for (const row of sources) if (!source.has(`M:${row.menuId}:detail`)) source.set(`M:${row.menuId}:detail`, selectMenuDescriptionSource(row.foreignKoreanDescription, null).text);
  for (const menuId of menuIds) if (!source.has(`M:${menuId}:origin`)) source.set(`M:${menuId}:origin`, origins.filter(row => row.menuId === menuId).map(row => `${row.ingredient}: ${row.origin}`).join("\n"));
  for (const origin of origins) { source.set(`R:${origin.originId}:ingredient`, origin.ingredient); source.set(`R:${origin.originId}:origin`, origin.origin); }
  const result: QrMenuTranslations = {};
  for (const row of rows) {
    if (!MENU_TRANSLATION_LOCALES.includes(row.localeCode as MenuTranslationLocale)) continue;
    const key = row.menuId !== null ? `M:${row.menuId}:${row.fieldCode}` : row.categoryId !== null ? `C:${row.categoryId}:${row.fieldCode}` : row.modifierGroupId !== null ? `G:${row.modifierGroupId}:${row.fieldCode}` : row.modifierOptionId !== null ? `O:${row.modifierOptionId}:${row.fieldCode}` : `R:${row.originId}:${row.fieldCode}`;
    if (!source.has(key) || translationState(source.get(key), row.translatedText, row.sourceHash) !== "CURRENT") continue;
    (result[key] ??= {})[row.localeCode as MenuTranslationLocale] = row.translatedText;
  }
  // Structured origin rows are translated only as a complete set; partial or
  // unverifiable translations must never hide an ingredient or country.
  for (const menuId of menuIds) {
    const menuOrigins = origins.filter(row => row.menuId === menuId);
    if (!menuOrigins.length || descriptions.find(row => row.menuId === menuId)?.originDescription) continue;
    for (const locale of MENU_TRANSLATION_LOCALES) {
      const lines = menuOrigins.map(row => {
        const ingredient = result[`R:${row.originId}:ingredient`]?.[locale];
        const origin = result[`R:${row.originId}:origin`]?.[locale];
        return ingredient && origin ? `${ingredient}: ${origin}` : null;
      });
      if (lines.every(Boolean) && !result[`M:${menuId}:origin`]?.[locale]) (result[`M:${menuId}:origin`] ??= {})[locale] = lines.join("\n");
    }
  }
  for (const key of Object.keys(result)) if (key.startsWith("R:")) delete result[key];
  return result;
}
