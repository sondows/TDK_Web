"use client";
/* eslint-disable @next/next/no-img-element -- QR image requests carry the customer's session cookie. */
import { useCallback, useEffect, useRef, useState } from "react";
import { useQrCustomerLanguage } from "@/app/qr/QrCustomerLanguageProvider";
import WebtoonReader, { type ReaderWebtoon } from "@/app/webtoon/WebtoonReader";
import { readJsonResponse } from "@/lib/api-response";
import { qrText } from "@/lib/qr-copy";
import { QR_BOTTOM_NAV_HEIGHT } from "./QrBottomNavigation";

type Card = { id: string; slug: string; title: string; thumbnailUrl: string | null };
type Settings = { title: string; columns: 1 | 2 };

function WebtoonCards({ cards, settings, onOpen }: { cards: Card[]; settings: Settings; onOpen: (card: Card) => void }) {
  return <section aria-label={settings.title} className="px-4 pb-8 pt-5">
    <h2 className="mb-3 break-words text-lg font-bold text-slate-900">{settings.title}</h2>
    <div className={`grid gap-3 ${settings.columns === 2 ? "grid-cols-2" : "grid-cols-1"}`}>
      {cards.map(card => <button className="min-w-0 overflow-hidden rounded-xl border border-slate-200 text-left" key={card.id} onClick={() => onOpen(card)} type="button">
        <span className="block break-words px-2 py-2 text-center font-bold">{card.title}</span>
        {card.thumbnailUrl ? <img alt="" className="aspect-[16/10] w-full object-cover" src={card.thumbnailUrl} /> : <span className="block aspect-[16/10] bg-slate-100" />}
      </button>)}
    </div>
  </section>;
}

export default function QrWebtoonSection({ storeName }: { storeName: string }) {
  const { locale, openLanguageSettings } = useQrCustomerLanguage();
  const [cards, setCards] = useState<Card[]>([]);
  const [settings, setSettings] = useState<Settings>({ title: "", columns: 1 });
  const [active, setActive] = useState<ReaderWebtoon | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const scrollY = useRef(0);
  const listOpenRef = useRef(false);
  const detailRequest = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const path = `/api/qr/webtoons?locale=${encodeURIComponent(locale)}`;
    fetch(path, { cache: "no-store", signal: controller.signal }).then(response => response.ok ? readJsonResponse<{ webtoons: Card[]; settings: Settings }>(response, path, "qr-webtoon-list") : null).then(data => {
      if (!controller.signal.aborted) { setCards(data?.webtoons ?? []); setSettings(data?.settings ?? { title: "", columns: 1 }); }
    }).catch(() => undefined);
    return () => controller.abort();
  }, [locale, listOpen]);
  const close = useCallback(() => {
    detailRequest.current?.abort(); detailRequest.current = null;
    setActive(null); setListOpen(false); listOpenRef.current = false;
    requestAnimationFrame(() => window.scrollTo(0, scrollY.current));
  }, []);
  useEffect(() => {
    const openList = () => { scrollY.current = window.scrollY; listOpenRef.current = true; setListOpen(true); };
    const returnToList = () => { detailRequest.current?.abort(); detailRequest.current = null; setActive(null); listOpenRef.current = true; setListOpen(true); };
    window.addEventListener("qr-webtoon-open-list", openList);
    window.addEventListener("qr-webtoon-close", close);
    window.addEventListener("qr-webtoon-return-list", returnToList);
    return () => { window.removeEventListener("qr-webtoon-open-list", openList); window.removeEventListener("qr-webtoon-close", close); window.removeEventListener("qr-webtoon-return-list", returnToList); detailRequest.current?.abort(); };
  }, [close]);
  useEffect(() => {
    if (!listOpen) return;
    const previous = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => { document.documentElement.style.overflow = previous; };
  }, [listOpen]);
  const open = async (card: Card) => {
    if (!listOpenRef.current) scrollY.current = window.scrollY;
    const path = `/api/qr/webtoons?id=${encodeURIComponent(card.id)}&locale=${encodeURIComponent(locale)}`;
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    try {
      const response = await fetch(path, { cache: "no-store", signal: controller.signal });
      if (!response.ok) return;
      const data = await readJsonResponse<{ webtoon: ReaderWebtoon }>(response, path, "qr-webtoon-detail");
      if (!controller.signal.aborted) setActive(data.webtoon);
    } catch { /* Keep the current order history or list available. */ }
    finally { if (detailRequest.current === controller) detailRequest.current = null; }
  };
  const listSettings = { ...settings, title: settings.title || qrText(locale, "webtoons") };
  return <>
    {cards.length > 0 && <WebtoonCards cards={cards} settings={listSettings} onOpen={card => void open(card)} />}
    {listOpen && <div className="fixed inset-0 z-[60] flex h-[100dvh] flex-col bg-white text-slate-900" role="dialog" aria-label={listSettings.title} aria-modal="true">
      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain"><div className="mx-auto w-full max-w-2xl">
        <WebtoonCards cards={cards} settings={listSettings} onOpen={card => void open(card)} />
        {cards.length === 0 && <p className="px-4 text-sm text-slate-500">{qrText(locale, "noWebtoons")}</p>}
      </div></main>
      <nav aria-label={qrText(locale, "bottomMenu")} className="mx-auto grid w-full max-w-2xl shrink-0 grid-cols-3 border-t border-[#D1D5DB] bg-[#F3F4F6] pb-[env(safe-area-inset-bottom)]" style={{ minHeight: QR_BOTTOM_NAV_HEIGHT }}>
        <button className="flex min-h-[4.5rem] flex-col items-center justify-center gap-0.5 text-slate-600" onClick={close} type="button"><svg aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5M9 21v-7h6v7" /></svg><span className="text-[11px]">{qrText(locale, "home")}</span></button>
        <span aria-hidden="true" />
        <button className="flex min-h-[4.5rem] flex-col items-center justify-center gap-0.5 text-slate-600" onClick={openLanguageSettings} type="button"><svg aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" /></svg><span className="text-[11px]">{qrText(locale, "language")}</span></button>
      </nav>
    </div>}
    {active && <WebtoonReader initialWebtoon={active} storeName={storeName} />}
  </>;
}
