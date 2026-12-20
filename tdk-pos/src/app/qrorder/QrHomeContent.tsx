"use client";

import QrWebtoonCard, { type QrWebtoonCardData } from "./QrWebtoonCard";
import { useQrCustomerLanguage } from "@/app/qr/QrCustomerLanguageProvider";
import { qrText } from "@/lib/qr-copy";
import QrNoticeBlocks from "@/app/qr/QrNoticeBlocks";
import type { QrPublicNotice } from "@/lib/qr-notice-model";
import { useEffect, useId, useState } from "react";
import { readJsonResponse } from "@/lib/api-response";
import { WebtoonScenes, type ReaderWebtoon } from "@/app/webtoon/WebtoonReader";

export type QrHomeContentItem = {
  id: string;
  type: "text" | "webtoon" | "notice";
  blocks?: QrPublicNotice["blocks"];
  text?: string;
  webtoonId?: string;
  title?: string;
  thumbnailUrl?: string | null;
};

type NoticeAccordion = { expandedIds: ReadonlySet<string>; onToggle: (id: string) => void };

function openWebtoon(webtoonId: string) {
  window.dispatchEvent(new CustomEvent("qr-webtoon-open-id", { detail: { id: webtoonId } }));
}

function InlineWebtoon({ webtoonId }: { webtoonId: string }) {
  const { locale } = useQrCustomerLanguage();
  const [result, setResult] = useState<ReaderWebtoon | null | undefined>(undefined);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const path = `/api/qr/webtoons?id=${encodeURIComponent(webtoonId)}&locale=${encodeURIComponent(locale)}`;
    fetch(path, { cache: "no-store", signal: controller.signal })
      .then(response => response.ok ? readJsonResponse<{ webtoon?: ReaderWebtoon }>(response, path, "qr-inline-webtoon") : null)
      .then(data => { if (!controller.signal.aborted) setResult(data?.webtoon ?? null); })
      .catch(() => { if (!controller.signal.aborted) setResult(null); });
    return () => controller.abort();
  }, [webtoonId, locale, attempt]);
  if (result === undefined) return <p role="status" className="py-2 text-sm text-slate-500">{qrText(locale, "loading")}</p>;
  if (!result) return <div role="status" className="py-2 text-sm text-slate-500">
    <p>{qrText(locale, "genericError")}</p>
    <button className="min-h-11 underline" onClick={() => { setResult(undefined); setAttempt(value => value + 1); }} type="button">{qrText(locale, "retry")}</button>
  </div>;
  return <>
    <WebtoonScenes webtoon={result} locale={locale} />
    <button className="min-h-11 w-full text-sm font-semibold text-slate-700 underline" onClick={() => openWebtoon(webtoonId)} type="button">{qrText(locale, "viewWebtoon")}</button>
  </>;
}

function AccordionNotice({ item, expanded, onToggle }: { item: QrHomeContentItem; expanded: boolean; onToggle: () => void }) {
  const { locale } = useQrCustomerLanguage();
  const bodyId = useId();
  // Legacy text items have no separate title. Use the first non-empty line as their heading.
  const firstLine = item.text?.split(/\r?\n/).map(line => line.trim()).find(Boolean) ?? "";
  const titleChars = Array.from(firstLine);
  const title = item.title || (titleChars.length > 100 ? `${titleChars.slice(0, 100).join("")}…` : firstLine) || qrText(locale, "storeNotice");
  return <div className="w-full min-w-0" data-qr-top-notice={item.id}>
    <button aria-controls={bodyId} aria-expanded={expanded} className="flex min-h-11 w-full items-center gap-3 py-2 text-slate-700" onClick={onToggle} type="button">
      <svg aria-hidden="true" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" viewBox="0 0 24 24">
        {item.type === "webtoon" ? <path d="M12 6.2c-2.1-1.5-5.2-2-8-1.2v13c2.8-.8 5.9-.3 8 1.2m0-13c2.1-1.5 5.2-2 8-1.2v13c-2.8-.8-5.9-.3-8 1.2m0-13v13" /> : <><path d="M6 3.8h8l4 4V20H6V3.8Z" /><path d="M14 4v4h4M9 12h6m-6 3h6" /></>}
      </svg>
      <span className="min-w-0 flex-1 break-words whitespace-normal text-center font-semibold">{title}</span>
      <svg aria-hidden="true" className="size-5 shrink-0 text-slate-500" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24"><path d={expanded ? "m6 15 6-6 6 6" : "m6 9 6 6 6-6"} /></svg>
    </button>
    <div data-qr-notice-body hidden={!expanded} id={bodyId}>
      {expanded && <div className="w-full min-w-0 pb-3">
        {item.type === "notice" && item.blocks ? <QrNoticeBlocks blocks={item.blocks} /> : item.type === "text"
          ? <p className="w-full whitespace-pre-line break-words py-1 text-center">{item.text}</p>
          : item.webtoonId && <InlineWebtoon key={`${item.webtoonId}:${locale}`} webtoonId={item.webtoonId} />}
      </div>}
    </div>
  </div>;
}

export default function QrHomeContent({ items, position, accordion }: { items: QrHomeContentItem[]; position: "top" | "bottom"; accordion?: NoticeAccordion }) {
  const { locale } = useQrCustomerLanguage();
  if (!items.length) return null;

  if (position === "top" && accordion) return <section aria-label={qrText(locale, "storeNotice")} className="relative z-[1] mx-auto flex w-full max-w-2xl flex-col items-center divide-y divide-slate-200 px-4 py-1 text-center">
    {items.filter(item => item.type === "notice" ? Boolean(item.blocks?.length) : item.type === "text" ? Boolean(item.text?.trim()) : Boolean(item.webtoonId && item.title)).map(item => <AccordionNotice expanded={accordion.expandedIds.has(item.id)} item={item} key={item.id} onToggle={() => accordion.onToggle(item.id)} />)}
  </section>;

  if (position === "top") return <section aria-label={qrText(locale, "storeNotice")} className="relative z-[1] mx-auto flex w-full max-w-2xl flex-col items-center px-4 py-1 text-center">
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
