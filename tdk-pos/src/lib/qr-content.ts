import "server-only";

import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { qrContentItems, qrNotices, webtoons } from "@/db/schema";
import { linkedQrNotice, parseQrNoticeTranslations, type QrPublicNotice } from "@/lib/qr-notice-model";
import { WEBTOON_LOCALES, parseWebtoonContent, parseWebtoonTranslations, resolveWebtoonText, type WebtoonLocale } from "@/lib/webtoon-model";
import {
  parseQrContentArea, parseQrContentTranslations, resolveQrContentText,
  type QrContentPosition, type QrContentScreen, type QrContentTranslations,
} from "@/lib/qr-content-model";

export type QrContentItemRecord = {
  id: string;
  screen: QrContentScreen;
  position: QrContentPosition;
  type: "text" | "webtoon" | "notice";
  translations: QrContentTranslations | null;
  webtoonId: string | null;
  noticeId: string | null;
  notice?: QrPublicNotice | null;
  isActive: boolean;
  sortOrder: number;
  revision: number;
  createdAt: Date;
  updatedAt: Date;
};

function toRecord(row: typeof qrContentItems.$inferSelect): QrContentItemRecord {
  return {
    id: String(row.contentItemId), screen: row.screenCode, position: row.positionCode,
    type: row.contentType, translations: parseQrContentTranslations(row.translationsJson),
    webtoonId: row.webtoonId === null ? null : String(row.webtoonId), noticeId: row.noticeId === null ? null : String(row.noticeId), isActive: row.isActive === 1,
    sortOrder: row.sortOrder, revision: Number(row.revision), createdAt: row.createdAt, updatedAt: row.updatedAt,
  };
}

export async function listQrContentItems(screen: QrContentScreen, position: QrContentPosition, includeInactive = true) {
  const rows = await db.select({ item: qrContentItems, notice: qrNotices }).from(qrContentItems).leftJoin(qrNotices, eq(qrContentItems.noticeId, qrNotices.noticeId)).where(and(
    eq(qrContentItems.screenCode, screen), eq(qrContentItems.positionCode, position),
    ...(includeInactive ? [] : [eq(qrContentItems.isActive, 1)]),
  )).orderBy(asc(qrContentItems.sortOrder), asc(qrContentItems.contentItemId));
  return rows.map(({ item, notice }) => { const translations = notice ? parseQrNoticeTranslations(notice.translationsJson) : null; return { ...toRecord(item), notice: notice && translations ? linkedQrNotice(notice.noticeId, translations, "ko") : null }; });
}

export async function getQrContentItem(contentItemId: number) {
  const [row] = await db.select({ item: qrContentItems, notice: qrNotices }).from(qrContentItems).leftJoin(qrNotices, eq(qrContentItems.noticeId, qrNotices.noticeId)).where(eq(qrContentItems.contentItemId, contentItemId)).limit(1);
  if (!row) return null;
  const translations = row.notice ? parseQrNoticeTranslations(row.notice.translationsJson) : null;
  return { ...toRecord(row.item), notice: row.notice && translations ? linkedQrNotice(row.notice.noticeId, translations, "ko") : null };
}

export async function qrWebtoonExists(webtoonId: number) {
  const [row] = await db.select({ id: webtoons.webtoonId }).from(webtoons).where(eq(webtoons.webtoonId, webtoonId)).limit(1);
  return Boolean(row);
}

/** Small manager choice list. Canonical webtoon assets and captions stay in webtoon storage. */
export async function listQrContentWebtoonChoices() {
  const rows = await db.select().from(webtoons).orderBy(asc(webtoons.sortOrder), asc(webtoons.webtoonId));
  return rows.flatMap(row => {
    const translations = parseWebtoonTranslations(row.translationsJson);
    if (!translations) return [];
    const titles = Object.fromEntries(WEBTOON_LOCALES.map(locale => {
      const localized = locale === "ko" ? undefined : translations.title?.[locale];
      return [locale, localized ? resolveWebtoonText(row.titleKo, localized) : row.titleKo];
    })) as Record<WebtoonLocale, string>;
    return [{
      id: String(row.webtoonId), titleKo: row.titleKo, titles,
      thumbnailUrl: row.thumbnailAssetId ? `/api/webtoons/images/${row.thumbnailAssetId}` : null,
      qrEnabled: Boolean(row.qrEnabled), publicEnabled: Boolean(row.publicEnabled),
      customerEligible: Boolean(parseWebtoonContent(row.contentJson)?.length),
      sortOrder: row.sortOrder, revision: Number(row.revision),
    }];
  });
}

/** Read one customer area with a single join; linked webtoon data is always live and QR-gated. */
export async function listCustomerQrContent(screen: QrContentScreen, position: QrContentPosition, locale: WebtoonLocale) {
  const rows = await db.select({ item: qrContentItems, webtoon: webtoons, notice: qrNotices })
    .from(qrContentItems)
    .leftJoin(webtoons, eq(qrContentItems.webtoonId, webtoons.webtoonId))
    .leftJoin(qrNotices, eq(qrContentItems.noticeId, qrNotices.noticeId))
    .where(and(
      eq(qrContentItems.screenCode, screen), eq(qrContentItems.positionCode, position),
      eq(qrContentItems.isActive, 1),
    ))
    .orderBy(asc(qrContentItems.sortOrder), asc(qrContentItems.contentItemId));

  const result: Array<Record<string, unknown>> = [];
  for (const { item, webtoon, notice } of rows) {
    if (item.contentType === "notice") {
      const translations = notice && parseQrNoticeTranslations(notice.translationsJson);
      const resolved = notice && translations && linkedQrNotice(notice.noticeId, translations, locale);
      if (resolved && resolved.blocks.some(block => block.type === "image" || block.text.trim())) result.push({ id: String(item.contentItemId), type: "notice", title: resolved.title, blocks: resolved.blocks });
      continue;
    }
    if (item.contentType === "text") {
      const translations = parseQrContentTranslations(item.translationsJson);
      if (!translations) continue;
      const text = resolveQrContentText(translations, locale);
      if (text.trim()) result.push({ id: String(item.contentItemId), type: "text", text });
      continue;
    }
    if (!webtoon || webtoon.qrEnabled !== 1) continue;
    const content = parseWebtoonContent(webtoon.contentJson);
    const translations = parseWebtoonTranslations(webtoon.translationsJson);
    if (!content?.length || !translations) continue;
    if (position === "bottom" && !webtoon.thumbnailAssetId) continue;
    const localized = locale === "ko" ? undefined : translations.title?.[locale];
    result.push({
      id: String(item.contentItemId), type: "webtoon", webtoonId: String(webtoon.webtoonId),
      title: localized ? resolveWebtoonText(webtoon.titleKo, localized) : webtoon.titleKo,
      thumbnailUrl: webtoon.thumbnailAssetId ? `/api/webtoons/images/${webtoon.thumbnailAssetId}` : null,
    });
  }
  return result;
}

export function validQrContentArea(screen: unknown, position: unknown) {
  return parseQrContentArea(screen, position);
}
