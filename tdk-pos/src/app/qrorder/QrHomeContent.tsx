"use client";

import QrWebtoonCard, { type QrWebtoonCardData } from "./QrWebtoonCard";
import { useQrCustomerLanguage } from "@/app/qr/QrCustomerLanguageProvider";
import { qrText } from "@/lib/qr-copy";
import QrNoticeBlocks from "@/app/qr/QrNoticeBlocks";
import type { QrPublicNotice } from "@/lib/qr-notice-model";

export type QrHomeContentItem = {
  id: string;
  type: "text" | "webtoon" | "notice";
  blocks?: QrPublicNotice["blocks"];
  text?: string;
  webtoonId?: string;
  title?: string;
  thumbnailUrl?: string | null;
};

export default function QrHomeContent({ items, position }: { items: QrHomeContentItem[]; position: "top" | "bottom" }) {
  const { locale } = useQrCustomerLanguage();
  if (!items.length) return null;

  const openWebtoon = (webtoonId: string) => {
    window.dispatchEvent(new CustomEvent("qr-webtoon-open-id", { detail: { id: webtoonId } }));
  };

  if (position === "top") return <section aria-label={qrText(locale, "storeNotice")} className="mx-auto flex w-full max-w-2xl flex-col items-center px-4 py-1 text-center">
    {items.map(item => item.type === "notice" ? item.blocks && <QrNoticeBlocks blocks={item.blocks} key={item.id} /> : item.type === "text"
      ? item.text?.trim() && <p className="w-full whitespace-pre-line break-words py-1 text-center" key={item.id}>{item.text}</p>
      : item.webtoonId && item.title && <button className="w-full break-words py-1 text-center font-semibold" key={item.id} onClick={() => openWebtoon(item.webtoonId!)} type="button">{item.title}</button>)}
  </section>;

  return <section aria-label={qrText(locale, "storeNotice")} className="mx-auto mt-[50px] flex w-full max-w-2xl flex-col gap-3 px-4 pb-4">
    {items.map(item => item.type === "notice" ? item.blocks && <QrNoticeBlocks blocks={item.blocks} key={item.id} /> : item.type === "text"
      ? item.text?.trim() && <p className="whitespace-pre-line break-words py-1 text-center" key={item.id}>{item.text}</p>
      : item.webtoonId && item.title && <QrWebtoonCard card={{ id: item.webtoonId, title: item.title, thumbnailUrl: item.thumbnailUrl ?? null } satisfies QrWebtoonCardData} key={item.id} onOpen={card => openWebtoon(card.id)} />)}
  </section>;
}
