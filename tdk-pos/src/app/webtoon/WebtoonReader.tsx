"use client";
/* eslint-disable @next/next/no-img-element -- direct requests enforce current audience visibility and no-store. */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useQrCustomerLanguage } from "@/app/qr/QrCustomerLanguageProvider";
import { useRouter } from "next/navigation";
import { readJsonResponse } from "@/lib/api-response";
import { qrText } from "@/lib/qr-copy";
import type { QrLocale } from "@/lib/qr-customer-language";
import type { WebtoonCaptionBox } from "@/lib/webtoon-model";
import QrWebtoonBottomMenu from "@/app/qrorder/QrWebtoonBottomMenu";
import WebtoonFittedCaption from "./WebtoonFittedCaption";
import WebtoonBrandHeader from "./WebtoonBrandHeader";

export type ReaderWebtoon = { id: string; slug: string; title: string; thumbnailUrl: string | null; sceneGapPx?: number; panels: Array<{ id: string; imageUrl: string; caption?: string; captionBox?: WebtoonCaptionBox; overlays: Array<{ id: string; kind: string; text: string; x: number; y: number; width: number; fontSize: number; align: string; color: string; bubbleEnabled: boolean; bubbleColor: string }> }> };
export function WebtoonScenes({ webtoon, locale }: { webtoon: ReaderWebtoon; locale: QrLocale }) {
  return <>
  {webtoon.thumbnailUrl && <section className="w-full pt-3" style={{ paddingBottom: webtoon.panels.length ? Math.max(0, Math.min(100, webtoon.sceneGapPx ?? 0)) : 0 }}>
    <div className="relative aspect-video w-full">
      <img alt="" className="absolute inset-0 block h-full w-full object-contain" draggable={false} src={webtoon.thumbnailUrl} />
    </div>
  </section>}
  {webtoon.panels.map((panel, index) => <section className="w-full bg-white" key={panel.id} style={{ paddingBottom: index < webtoon.panels.length - 1 ? Math.max(0, Math.min(100, webtoon.sceneGapPx ?? 0)) : 0 }}><div className="relative w-full">
    <img alt="" className="block h-auto w-full" draggable={false} src={panel.imageUrl} />
    {panel.caption && panel.captionBox && <WebtoonFittedCaption box={panel.captionBox} text={panel.caption} locale={locale} />}
    {panel.overlays.map(overlay => <div key={overlay.id} style={{ position: "absolute", left: `${overlay.x}%`, top: `${overlay.y}%`, width: `${overlay.width}%`, color: overlay.color, fontSize: `${overlay.fontSize}cqw`, textAlign: overlay.align as CanvasTextAlign, lineHeight: 1.25, overflowWrap: "anywhere", padding: "0.5cqw", background: overlay.bubbleEnabled ? overlay.bubbleColor : "transparent", borderRadius: overlay.kind === "BUBBLE" ? "9999px" : "0" }} className="[container-type:inline-size]">{overlay.text}</div>)}
  </div></section>)}
  </>;
}
function Reader({ webtoon, publicMode, onClose, onOrder }: { webtoon: ReaderWebtoon; publicMode: boolean; onClose?: () => void; onOrder?: () => void }) {
  const router = useRouter();
  const { locale, openLanguageSettings } = useQrCustomerLanguage();
  const [menuOpen, setMenuOpen] = useState(false);
  const drag = useRef<{ y: number; dragged: boolean } | null>(null);
  const suppressClick = useRef(false);
  const scroller = useRef<HTMLElement>(null);
  const contentScroller = useRef<HTMLDivElement>(null);
  const savedScroll = useRef(0);
  useLayoutEffect(() => { contentScroller.current?.scrollTo({ top: 0 }); }, []);
  useEffect(() => {
    if (publicMode) return;
    const body = document.body;
    const oldOverflow = body.style.overflow;
    body.style.overflow = "hidden";
    return () => { body.style.overflow = oldOverflow; };
  }, [publicMode]);
  const goHome = () => { if (onClose) { onClose(); return; } if (publicMode) { router.push("/webtoon"); return; } window.dispatchEvent(new Event("qr-webtoon-close")); };
  const goList = () => { if (onClose) { onClose(); return; } if (publicMode) { router.push("/webtoon"); return; } window.dispatchEvent(new Event("qr-webtoon-return-list")); };
  const goOrder = onOrder ?? (() => router.push("/qrorder/order"));
  return <main className="fixed inset-0 z-[90] flex h-[100dvh] flex-col overflow-hidden bg-white text-slate-900" ref={scroller}>
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" onScroll={event => { if (!publicMode) savedScroll.current = event.currentTarget.scrollTop; }} ref={contentScroller}>
      <WebtoonBrandHeader />
      <header className="w-full pt-4 text-center">
        <h1 className="mx-4 mt-[6px] break-words text-center text-[26px] font-extrabold leading-[1.3] text-[#222222]">{webtoon.title}</h1>
      </header>
      <WebtoonScenes webtoon={webtoon} locale={locale} />
      <div className="h-[calc(5.5rem+env(safe-area-inset-bottom))]" />
    </div>
    {publicMode ? <div className="absolute inset-x-0 bottom-0 z-10 flex flex-col items-center pb-[env(safe-area-inset-bottom)]">
      <button aria-label={qrText(locale, menuOpen ? "hideReaderMenu" : "showReaderMenu")} aria-expanded={menuOpen} className="h-7 w-16 touch-none rounded-t-full bg-white/90 shadow-[0_-2px_12px_rgba(0,0,0,0.14)]" onClick={() => { if (suppressClick.current) { suppressClick.current = false; return; } setMenuOpen(open => !open); }} onPointerDown={event => { suppressClick.current = false; event.currentTarget.setPointerCapture(event.pointerId); drag.current = { y: event.clientY, dragged: false }; }} onPointerMove={event => { if (drag.current && Math.abs(event.clientY - drag.current.y) > 16) drag.current.dragged = true; }} onPointerUp={event => { const state = drag.current; if (state?.dragged) { suppressClick.current = true; setMenuOpen(event.clientY < state.y); } drag.current = null; }} onPointerCancel={() => { drag.current = null; suppressClick.current = false; }} type="button"><span aria-hidden="true" className="mx-auto block h-1 w-8 rounded-full bg-slate-400" /></button>
      <div className={`w-full overflow-hidden transition-[height] duration-300 ${menuOpen ? "h-16" : "h-0"}`} inert={!menuOpen}>
        <nav aria-label={qrText(locale, "bottomMenu")} className="mx-auto grid h-16 w-full max-w-2xl grid-cols-3 bg-white/95 shadow-[0_-2px_16px_rgba(0,0,0,0.08)] backdrop-blur">
          <button aria-label={qrText(locale, "home")} className="flex flex-col items-center justify-center gap-0.5 text-slate-600" onClick={goHome} type="button"><svg aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-6v-7h-4v7H4a1 1 0 0 1-1-1z" /></svg><span className="text-[11px]">{qrText(locale, "home")}</span></button>
          <button aria-label={qrText(locale, "webtoonList")} className="flex flex-col items-center justify-center gap-0.5 text-slate-600" onClick={goList} type="button"><svg aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M4 5h16M4 12h16M4 19h16" /></svg><span className="text-[11px]">{qrText(locale, "webtoonList")}</span></button>
          <button aria-label={qrText(locale, "language")} className="flex flex-col items-center justify-center gap-0.5 text-slate-600" onClick={openLanguageSettings} type="button"><svg aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20" /></svg><span className="text-[11px]">{qrText(locale, "language")}</span></button>
        </nav>
      </div>
    </div> : <QrWebtoonBottomMenu mode="reader" onHome={goHome} onList={goList} onOrder={goOrder} />}
  </main>;
}
export default function WebtoonReader({ initialWebtoon, publicMode = false, onClose, onOrder }: { initialWebtoon: ReaderWebtoon; publicMode?: boolean; onClose?: () => void; onOrder?: () => void; storeName?: string }) {
  const { locale } = useQrCustomerLanguage();
  const [webtoon, setWebtoon] = useState(initialWebtoon);
  useEffect(() => {
    if (onClose) return;
    const controller = new AbortController();
    const endpoint = publicMode ? `/api/webtoons/${encodeURIComponent(initialWebtoon.slug)}` : `/api/qr/webtoons?id=${encodeURIComponent(initialWebtoon.id)}`;
    const requestUrl = `${endpoint}${endpoint.includes("?") ? "&" : "?"}locale=${encodeURIComponent(locale)}`;
    fetch(requestUrl, { cache: "no-store", signal: controller.signal }).then(response => response.ok ? readJsonResponse<{ webtoon?: ReaderWebtoon }>(response, requestUrl, "webtoon-reader-language") : null).then(data => {
      const value = publicMode ? data?.webtoon : data?.webtoon;
      if (value && !controller.signal.aborted) setWebtoon(value);
    }).catch(() => undefined);
    return () => controller.abort();
  }, [initialWebtoon.id, initialWebtoon.slug, locale, publicMode, onClose]);
  return <Reader webtoon={webtoon} publicMode={publicMode} onClose={onClose} onOrder={onOrder} />;
}
