import type { QrContentItemRecord } from "@/lib/qr-content";
import type { QrPublicNotice } from "@/lib/qr-notice-model";

export type QrContentPreviewWebtoon = {
  id: string;
  titleKo: string;
  thumbnailUrl: string | null;
  qrEnabled: boolean;
  customerEligible: boolean;
};

export type QrContentPreviewItem = {
  id: string;
  type: "text" | "webtoon" | "notice";
  blocks?: QrPublicNotice["blocks"];
  text?: string;
  webtoonId?: string;
  title?: string;
  thumbnailUrl?: string | null;
};

export function toQrContentPreviewItems(items: QrContentItemRecord[], webtoons: QrContentPreviewWebtoon[]): QrContentPreviewItem[] {
  return items.flatMap<QrContentPreviewItem>(item => {
    if (!item.isActive) return [];
    if (item.type === "notice") return item.notice?.blocks.some(block => block.type === "image" || block.text.trim()) ? [{ id: item.id, type: "notice", blocks: item.notice.blocks }] : [];
    if (item.type === "text") {
      const text = item.translations?.ko?.trim();
      return text ? [{ id: item.id, type: "text" as const, text }] : [];
    }
    const webtoon = webtoons.find(value => value.id === item.webtoonId);
    if (!webtoon?.qrEnabled || !webtoon.customerEligible || (item.position === "bottom" && !webtoon.thumbnailUrl)) return [];
    return [{ id: item.id, type: "webtoon" as const, webtoonId: webtoon.id, title: webtoon.titleKo, thumbnailUrl: webtoon.thumbnailUrl }];
  });
}
