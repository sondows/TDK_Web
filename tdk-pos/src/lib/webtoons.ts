import "server-only";

import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { webtoonAssets, webtoonDisplaySettings, webtoons } from "@/db/schema";
import { qrText } from "@/lib/qr-copy";
import { parseWebtoonContent, parseWebtoonDisplayTranslations, parseWebtoonTranslations, resolveWebtoonText,
  webtoonTranslationState, type WebtoonLocale } from "@/lib/webtoon-model";

const DEFAULT_DISPLAY = { titleKo: "TDK 웹툰", translations: {}, columns: 1 as const, revision: 0 };

function displaySettings(row: typeof webtoonDisplaySettings.$inferSelect | undefined, locale: WebtoonLocale) {
  if (!row) return { ...DEFAULT_DISPLAY, title: qrText(locale, "webtoons") };
  const translations = parseWebtoonDisplayTranslations(row.translationsJson) ?? {};
  const candidate = translations[locale === "ko" ? "en" : locale];
  const title = locale !== "ko" && candidate && webtoonTranslationState(row.listTitleKo, candidate.text, candidate.sourceHash) === "CURRENT"
    ? candidate.text : row.listTitleKo;
  return { titleKo: row.listTitleKo, title, translations, columns: row.columns === 2 ? 2 as const : 1 as const, revision: Number(row.revision) };
}

export async function getWebtoonDisplaySettings(locale: WebtoonLocale = "ko") {
  const [row] = await db.select().from(webtoonDisplaySettings).where(eq(webtoonDisplaySettings.settingId, 1)).limit(1);
  return displaySettings(row, locale);
}

async function readerList(enabledColumn: typeof webtoons.qrEnabled | typeof webtoons.publicEnabled, locale: WebtoonLocale) {
  const rows = await db.select().from(webtoons).where(eq(enabledColumn, 1))
    .orderBy(asc(webtoons.sortOrder), asc(webtoons.webtoonId));
  const settings = await getWebtoonDisplaySettings(locale);
  const result = [];
  for (const row of rows) {
    const content = parseWebtoonContent(row.contentJson);
    const translations = parseWebtoonTranslations(row.translationsJson);
    if (!content || !translations) continue;
    const titleTranslation = translations.title?.[locale === "ko" ? "en" : locale];
    result.push({
      id: String(row.webtoonId), slug: row.slug,
      title: locale !== "ko" && titleTranslation ? resolveWebtoonText(row.titleKo, titleTranslation) : row.titleKo,
      thumbnailUrl: row.thumbnailAssetId ? `/api/webtoons/images/${row.thumbnailAssetId}` : null,
      panels: content.map(panel => ({
        id: panel.id, imageUrl: `/api/webtoons/images/${panel.assetId}`,
        caption: locale === "ko" ? panel.captionKo ?? "" : resolveWebtoonText(panel.captionKo ?? "", translations.captions?.[panel.id]?.[locale]),
        captionBox: panel.captionBox,
        overlays: panel.overlays.map(overlay => {
          const translation = locale === "ko" ? undefined : translations.overlays?.[overlay.id]?.[locale];
          return { id: overlay.id, kind: overlay.kind, text: translation ? resolveWebtoonText(overlay.textKo, translation) : overlay.textKo,
            x: overlay.x, y: overlay.y, width: overlay.width, fontSize: overlay.fontSize, align: overlay.align,
            color: overlay.color, bubbleEnabled: overlay.bubbleEnabled, bubbleColor: overlay.bubbleColor };
        }),
      })),
      revision: Number(row.revision), sceneGapPx: row.sceneGapPx,
    });
  }
  return { settings, webtoons: result };
}

export async function listQrWebtoons(locale: WebtoonLocale) {
  return readerList(webtoons.qrEnabled, locale);
}

export async function listPublicWebtoons(locale: WebtoonLocale) {
  return readerList(webtoons.publicEnabled, locale);
}

async function readerById(row: typeof webtoons.$inferSelect | undefined, locale: WebtoonLocale) {
  if (!row) return null;
  const content = parseWebtoonContent(row.contentJson);
  const translations = parseWebtoonTranslations(row.translationsJson);
  if (!content || !translations) return null;
  const titleTranslation = translations.title?.[locale === "ko" ? "en" : locale];
  return {
    id: String(row.webtoonId), slug: row.slug,
    title: locale !== "ko" && titleTranslation ? resolveWebtoonText(row.titleKo, titleTranslation) : row.titleKo,
    thumbnailUrl: row.thumbnailAssetId ? `/api/webtoons/images/${row.thumbnailAssetId}` : null,
    panels: content.map(panel => ({
      id: panel.id, imageUrl: `/api/webtoons/images/${panel.assetId}`,
      caption: locale === "ko" ? panel.captionKo ?? "" : resolveWebtoonText(panel.captionKo ?? "", translations.captions?.[panel.id]?.[locale]),
      captionBox: panel.captionBox,
      overlays: panel.overlays.map(overlay => {
        const translation = locale === "ko" ? undefined : translations.overlays?.[overlay.id]?.[locale];
        return { id: overlay.id, kind: overlay.kind, text: translation ? resolveWebtoonText(overlay.textKo, translation) : overlay.textKo,
          x: overlay.x, y: overlay.y, width: overlay.width, fontSize: overlay.fontSize, align: overlay.align,
          color: overlay.color, bubbleEnabled: overlay.bubbleEnabled, bubbleColor: overlay.bubbleColor };
      }),
    })),
    revision: Number(row.revision), sceneGapPx: row.sceneGapPx,
  };
}

export async function getQrWebtoon(webtoonId: number, locale: WebtoonLocale) {
  const [row] = await db.select().from(webtoons).where(and(eq(webtoons.webtoonId, webtoonId), eq(webtoons.qrEnabled, 1))).limit(1);
  return readerById(row, locale);
}

export async function getPublicWebtoon(slug: string, locale: WebtoonLocale) {
  const [row] = await db.select().from(webtoons).where(and(eq(webtoons.slug, slug), eq(webtoons.publicEnabled, 1))).limit(1);
  return readerById(row, locale);
}

export async function listAdminWebtoons() {
  const rows = await db.select().from(webtoons).orderBy(asc(webtoons.sortOrder), asc(webtoons.webtoonId));
  return rows.map(row => ({ id: String(row.webtoonId), slug: row.slug, titleKo: row.titleKo,
    thumbnailUrl: row.thumbnailAssetId ? `/api/webtoons/images/${row.thumbnailAssetId}` : null,
    qrEnabled: Boolean(row.qrEnabled), publicEnabled: Boolean(row.publicEnabled), sortOrder: row.sortOrder, sceneGapPx: row.sceneGapPx, revision: Number(row.revision) }));
}

export async function getAdminWebtoon(webtoonId: number) {
  const [row] = await db.select().from(webtoons).where(eq(webtoons.webtoonId, webtoonId)).limit(1);
  if (!row) return null;
  const content = parseWebtoonContent(row.contentJson);
  const translations = parseWebtoonTranslations(row.translationsJson);
  if (!content || !translations) throw new Error("WEBTOON_STORED_DATA_INVALID");
  return { id: String(row.webtoonId), slug: row.slug, titleKo: row.titleKo, thumbnailAssetId: row.thumbnailAssetId,
    thumbnailUrl: row.thumbnailAssetId ? `/api/webtoons/images/${row.thumbnailAssetId}` : null,
    panels: content, translations, qrEnabled: Boolean(row.qrEnabled), publicEnabled: Boolean(row.publicEnabled),
    sortOrder: row.sortOrder, sceneGapPx: row.sceneGapPx, revision: Number(row.revision) };
}

export async function getWebtoonImageAsset(assetId: string) {
  const [row] = await db.select({ asset: webtoonAssets, toon: webtoons })
    .from(webtoonAssets).innerJoin(webtoons, eq(webtoons.webtoonId, webtoonAssets.webtoonId))
    .where(eq(webtoonAssets.assetId, assetId)).limit(1);
  if (!row) return null;
  const content = parseWebtoonContent(row.toon.contentJson);
  if (!content) return null;
  const referenced = row.toon.thumbnailAssetId === assetId || content.some(panel => panel.assetId === assetId);
  return { assetId: row.asset.assetId, referenced, qrEnabled: Boolean(row.toon.qrEnabled), publicEnabled: Boolean(row.toon.publicEnabled) };
}
