"use client";

import QrWebtoonCard, { type QrWebtoonCardData } from "./QrWebtoonCard";
import { useQrCustomerLanguage } from "@/app/qr/QrCustomerLanguageProvider";
import { qrText } from "@/lib/qr-copy";
import QrNoticeBlocks from "@/app/qr/QrNoticeBlocks";
import type { QrPublicNotice } from "@/lib/qr-notice-model";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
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

function openWebtoon(webtoonId: string) {
  window.dispatchEvent(new CustomEvent("qr-webtoon-open-id", { detail: { id: webtoonId } }));
}

function lockNoticeBackground(scrollY: number, portalRoot: HTMLElement) {
  const body = document.body;
  const originalStyle = { position: body.style.position, top: body.style.top, left: body.style.left, right: body.style.right, width: body.style.width, overflow: body.style.overflow };
  const inertStates = [...body.children].filter((child): child is HTMLElement => child instanceof HTMLElement && child !== portalRoot).map(child => ({ child, inert: child.inert }));
  for (const entry of inertStates) entry.child.inert = true;
  body.style.position = "fixed";
  body.style.top = `${-scrollY}px`;
  body.style.left = "0";
  body.style.right = "0";
  body.style.width = "100%";
  body.style.overflow = "hidden";
  return () => {
    body.style.position = originalStyle.position;
    body.style.top = originalStyle.top;
    body.style.left = originalStyle.left;
    body.style.right = originalStyle.right;
    body.style.width = originalStyle.width;
    body.style.overflow = originalStyle.overflow;
    for (const entry of inertStates) entry.child.inert = entry.inert;
    window.scrollTo({ top: scrollY, behavior: "auto" });
  };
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

function FullScreenNotice({ item, onClose }: { item: QrHomeContentItem; onClose: () => void }) {
  const { locale } = useQrCustomerLanguage();
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => { closeRef.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); onClose(); return; }
      if (event.key !== "Tab") return;
      const dialog = closeRef.current?.closest<HTMLElement>("[role=dialog]");
      if (!dialog) return;
      const focusable = [...dialog.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')];
      if (!focusable.length) { event.preventDefault(); closeRef.current?.focus(); return; }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return <section aria-labelledby={titleId} aria-modal="true" className="fixed inset-0 z-[120] flex h-[100dvh] min-h-0 w-full flex-col overflow-hidden bg-white text-slate-900" data-qr-fullscreen-notice role="dialog" tabIndex={-1}>
    <header className="flex shrink-0 items-center gap-3 border-b border-slate-200 px-4 pb-3 pt-[calc(env(safe-area-inset-top)+0.75rem)]">
      <h2 className="min-w-0 flex-1 break-words text-lg font-bold" id={titleId}>{item.title || qrText(locale, "storeNotice")}</h2>
      <button aria-label={qrText(locale, "close")} className="grid size-11 shrink-0 place-items-center rounded-full text-slate-700 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600" onClick={onClose} ref={closeRef} type="button">
        <svg aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="2.25" viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18" /></svg>
      </button>
    </header>
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4" data-qr-fullscreen-notice-scroll>
      <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col">
        <div className="w-full min-w-0">
          {item.type === "notice" && item.blocks ? <QrNoticeBlocks blocks={item.blocks} /> : item.type === "text"
            ? <p className="w-full whitespace-pre-line break-words py-1">{item.text}</p>
            : item.webtoonId && <InlineWebtoon key={`${item.webtoonId}:${locale}`} webtoonId={item.webtoonId} />}
        </div>
        <button className="mt-6 min-h-12 w-full rounded-xl bg-blue-700 px-4 font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700" onClick={onClose} type="button">{qrText(locale, "close")}</button>
        <div aria-hidden="true" className="h-[max(1rem,env(safe-area-inset-bottom))] shrink-0" />
      </div>
    </div>
  </section>;
}

export default function QrHomeContent({ items, position }: { items: QrHomeContentItem[]; position: "top" | "bottom" }) {
  const { locale } = useQrCustomerLanguage();
  const [selected, setSelected] = useState<QrHomeContentItem | null>(null);
  const portalRoot = typeof document === "undefined" ? null : document.body;
  const selectedRef = useRef<QrHomeContentItem | null>(null);
  const historyToken = useRef<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const scrollYRef = useRef(0);
  const instanceId = useId();
  const restoreBackgroundRef = useRef<(() => void) | null>(null);
  const dismiss = useCallback(() => {
    historyToken.current = null;
    selectedRef.current = null;
    restoreBackgroundRef.current?.();
    restoreBackgroundRef.current = null;
    triggerRef.current?.focus({ preventScroll: true });
    setSelected(null);
  }, []);
  const close = useCallback(() => {
    if (!selectedRef.current) return;
    const token = historyToken.current;
    if (token && window.history.state?.tdkQrTopNotice === token) {
      window.history.back();
      return;
    }
    dismiss();
  }, [dismiss]);
  const open = (item: QrHomeContentItem, trigger: HTMLButtonElement) => {
    if (selectedRef.current) return;
    const token = `${instanceId}:${item.id}`;
    historyToken.current = token;
    selectedRef.current = item;
    triggerRef.current = trigger;
    scrollYRef.current = window.scrollY;
    if (portalRoot) restoreBackgroundRef.current = lockNoticeBackground(scrollYRef.current, portalRoot);
    window.history.pushState({ ...(window.history.state ?? {}), tdkQrTopNotice: token }, "", window.location.href);
    setSelected(item);
  };
  useEffect(() => {
    const onPopState = () => {
      if (!selectedRef.current) return;
      dismiss();
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [dismiss]);
  useEffect(() => () => {
    restoreBackgroundRef.current?.();
    restoreBackgroundRef.current = null;
  }, []);
  if (!items.length) return null;

  if (position === "top") return <section aria-label={qrText(locale, "storeNotice")} className="relative z-[1] mx-auto flex w-full max-w-2xl flex-col items-center divide-y divide-slate-200 px-4 py-1 text-center">
    {items.filter(item => item.type === "notice" ? Boolean(item.blocks?.length) : item.type === "text" ? Boolean(item.text?.trim()) : Boolean(item.webtoonId && item.title)).map(item => {
      // Legacy text content has no title field, so its first non-empty line remains the heading.
      const firstLine = item.text?.split(/\r?\n/).map(line => line.trim()).find(Boolean) ?? "";
      const titleChars = Array.from(firstLine);
      const title = item.title || (titleChars.length > 100 ? `${titleChars.slice(0, 100).join("")}…` : firstLine) || qrText(locale, "storeNotice");
      return <div className="w-full min-w-0" data-qr-top-notice={item.id} key={item.id}>
        <button aria-haspopup="dialog" className="flex min-h-11 w-full items-center gap-3 py-2 text-slate-700" onClick={event => open({ ...item, title }, event.currentTarget)} type="button">
          <svg aria-hidden="true" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" viewBox="0 0 24 24">
            {item.type === "webtoon" ? <path d="M12 6.2c-2.1-1.5-5.2-2-8-1.2v13c2.8-.8 5.9-.3 8 1.2m0-13c2.1-1.5 5.2-2 8-1.2v13c-2.8-.8-5.9-.3-8 1.2m0-13v13" /> : <><path d="M6 3.8h8l4 4V20H6V3.8Z" /><path d="M14 4v4h4M9 12h6m-6 3h6" /></>}
          </svg>
          <span className="min-w-0 flex-1 break-words whitespace-normal text-center font-semibold">{title}</span>
          <svg aria-hidden="true" className="size-5 shrink-0 text-slate-500" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24"><path d="m9 18 6-6-6-6" /></svg>
        </button>
      </div>;
    })}
    {selected && portalRoot && createPortal(<FullScreenNotice item={selected} onClose={close} />, portalRoot)}
  </section>;

  return <section aria-label={qrText(locale, "storeNotice")} className="mx-auto mt-[50px] flex w-full max-w-2xl flex-col gap-3 px-4 pb-4">
    {items.map(item => item.type === "notice" ? item.blocks && <QrNoticeBlocks blocks={item.blocks} key={item.id} /> : item.type === "text"
      ? item.text?.trim() && <p className="whitespace-pre-line break-words py-1 text-center" key={item.id}>{item.text}</p>
      : item.webtoonId && item.title && <QrWebtoonCard card={{ id: item.webtoonId, title: item.title, thumbnailUrl: item.thumbnailUrl ?? null } satisfies QrWebtoonCardData} key={item.id} onOpen={card => openWebtoon(card.id)} />)}
  </section>;
}
