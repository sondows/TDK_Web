"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { useQrCustomerLanguage } from "@/app/qr/QrCustomerLanguageProvider";
import WebtoonReader, { type ReaderWebtoon } from "@/app/webtoon/WebtoonReader";
import { readJsonResponse } from "@/lib/api-response";
import { qrText } from "@/lib/qr-copy";
import QrWebtoonBottomMenu from "./QrWebtoonBottomMenu";
import QrWebtoonCard, { type QrWebtoonCardData } from "./QrWebtoonCard";
import WebtoonBrandHeader from "@/app/webtoon/WebtoonBrandHeader";

type Card = QrWebtoonCardData & { slug: string };
type Settings = { title: string; titleKo?: string };

function WebtoonCards({ cards, settings, onOpen, showTitle = true }: { cards: Card[]; settings: Settings; onOpen: (card: Card) => void; showTitle?: boolean }) {
  return <section aria-label={settings.title} className="px-4 pb-8 pt-5">
    {showTitle && <h2 className="mb-4 flex min-w-0 items-center gap-2 border-b border-slate-200 pb-2 text-left text-lg font-bold text-slate-900">
      <svg aria-hidden="true" className="size-6 shrink-0" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M12 6c-2-2-5-2.5-9-1.5v13c4-1 7-.5 9 1.5m0-13c2-2 5-2.5 9-1.5v13c-4-1-7-.5-9 1.5m0-13v13" /></svg>
      <span className="break-words">{settings.title}</span>
    </h2>}
    <div className="grid grid-cols-1 gap-y-6">
      {cards.map(card => <QrWebtoonCard card={card} key={card.id} onOpen={() => onOpen(card)} />)}
    </div>
  </section>;
}

export default function QrWebtoonSection({ storeName, showHistoryCards = true, homeHref, onReturnHome, returnToCart = false, onReturnToCart }: { storeName: string; showHistoryCards?: boolean; homeHref?: string; onReturnHome?: () => void; returnToCart?: boolean; onReturnToCart?: () => void }) {
  const router = useRouter();
  const { locale } = useQrCustomerLanguage();
  const [cards, setCards] = useState<Card[]>([]);
  const [settings, setSettings] = useState<Settings>({ title: "" });
  const [active, setActive] = useState<ReaderWebtoon | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const portalRoot = typeof document === "undefined" ? null : document.body;
  const scrollY = useRef(0);
  const listOpenRef = useRef(false);
  const cartHistoryRef = useRef(false);
  const detailRequest = useRef<AbortController | null>(null);
  const open = useCallback(async (webtoonId: string) => {
    if (!listOpenRef.current) scrollY.current = window.scrollY;
    const path = `/api/qr/webtoons?id=${encodeURIComponent(webtoonId)}&locale=${encodeURIComponent(locale)}`;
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
  }, [locale]);
  useEffect(() => {
    if (!showHistoryCards && !listOpen) return;
    const controller = new AbortController();
    const path = `/api/qr/webtoons?locale=${encodeURIComponent(locale)}`;
    fetch(path, { cache: "no-store", signal: controller.signal }).then(response => response.ok ? readJsonResponse<{ webtoons: Card[]; settings: Settings }>(response, path, "qr-webtoon-list") : null).then(data => {
      if (!controller.signal.aborted) { setCards(data?.webtoons ?? []); setSettings(data?.settings ?? { title: "" }); }
    }).catch(() => undefined);
    return () => controller.abort();
  }, [locale, listOpen, showHistoryCards]);
  const closeOverlay = useCallback(() => {
    detailRequest.current?.abort(); detailRequest.current = null;
    setActive(null); setListOpen(false); listOpenRef.current = false;
  }, []);
  const close = useCallback(() => {
    closeOverlay();
    if (cartHistoryRef.current) {
      if (window.history.state?.tdkQrCartWebtoon) window.history.back();
      else { cartHistoryRef.current = false; onReturnToCart?.(); }
      return;
    }
    if (homeHref) { router.push(homeHref, { scroll: false }); return; }
    if (onReturnHome) { onReturnHome(); return; }
    requestAnimationFrame(() => window.scrollTo(0, scrollY.current));
  }, [closeOverlay, homeHref, onReturnHome, onReturnToCart, router]);
  const goOrder = useCallback(() => {
    if (cartHistoryRef.current) { close(); return; }
    closeOverlay();
    router.push("/qrorder/order");
  }, [close, closeOverlay, router]);
  useEffect(() => {
    const openList = () => {
      if (!listOpenRef.current) {
        scrollY.current = window.scrollY;
        if (returnToCart && !cartHistoryRef.current) {
          window.history.pushState({ ...(window.history.state ?? {}), tdkQrCartWebtoon: true }, "", window.location.href);
          cartHistoryRef.current = true;
        }
      }
      listOpenRef.current = true; setActive(null); setListOpen(true);
    };
    const returnToList = () => { detailRequest.current?.abort(); detailRequest.current = null; setActive(null); listOpenRef.current = true; setListOpen(true); };
    const openWebtoon = (event: Event) => {
      const id = (event as CustomEvent<{ id?: unknown }>).detail?.id;
      if (typeof id === "string" && /^[1-9]\d{0,14}$/.test(id)) void open(id);
    };
    window.addEventListener("qr-webtoon-open-list", openList);
    window.addEventListener("qr-webtoon-close", close);
    window.addEventListener("qr-webtoon-return-list", returnToList);
    window.addEventListener("qr-webtoon-open-id", openWebtoon);
    const onPopState = (event: PopStateEvent) => {
      if (cartHistoryRef.current && !event.state?.tdkQrCartWebtoon) {
        cartHistoryRef.current = false;
        closeOverlay();
        onReturnToCart?.();
      } else if (returnToCart && event.state?.tdkQrCartWebtoon && !cartHistoryRef.current) {
        cartHistoryRef.current = true;
        listOpenRef.current = true;
        setListOpen(true);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && cartHistoryRef.current && !document.querySelector('[aria-labelledby="qr-language-title"]')) close();
    };
    window.addEventListener("popstate", onPopState);
    window.addEventListener("keydown", onKeyDown);
    return () => { window.removeEventListener("qr-webtoon-open-list", openList); window.removeEventListener("qr-webtoon-close", close); window.removeEventListener("qr-webtoon-return-list", returnToList); window.removeEventListener("qr-webtoon-open-id", openWebtoon); window.removeEventListener("popstate", onPopState); window.removeEventListener("keydown", onKeyDown); detailRequest.current?.abort(); };
  }, [close, closeOverlay, open, returnToCart, onReturnToCart]);
  useEffect(() => {
    if (!listOpen) return;
    const previous = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => { document.documentElement.style.overflow = previous; };
  }, [listOpen]);
  const isDefaultTitle = settings.titleKo === "웹툰 이야기" || settings.titleKo === "매장웹툰" || settings.titleKo === "TDK 웹툰" || !settings.title.trim();
  const listSettings = { ...settings, title: isDefaultTitle ? qrText(locale, "webtoons") : settings.title };
  return <>
    {showHistoryCards && cards.length > 0 && <WebtoonCards cards={cards} settings={listSettings} onOpen={card => void open(card.id)} />}
    {listOpen && portalRoot && createPortal(<div className="fixed inset-0 z-[80] flex h-[100dvh] flex-col bg-white text-slate-900" role="dialog" aria-label={listSettings.title} aria-modal="true">
      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain"><WebtoonBrandHeader /><div className="mx-auto w-full max-w-2xl">
        <WebtoonCards cards={cards} settings={listSettings} showTitle={!isDefaultTitle} onOpen={card => void open(card.id)} />
        {cards.length === 0 && <p className="px-4 text-sm text-slate-500">{qrText(locale, "noWebtoons")}</p>}
      </div></main>
      <QrWebtoonBottomMenu mode="list" onHome={close} onList={() => { setActive(null); setListOpen(true); listOpenRef.current = true; }} onOrder={goOrder} />
    </div>, portalRoot)}
    {active && portalRoot && createPortal(<WebtoonReader initialWebtoon={active} onOrder={goOrder} storeName={storeName} />, portalRoot)}
  </>;
}
