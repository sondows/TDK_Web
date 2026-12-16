"use client";

import { useEffect, useRef, useState, type TouchEvent } from "react";
import Image from "next/image";
import { getQrHeroTouchIntent } from "@/lib/qr-hero-touch-intent";
import { QR_TITLE_AUTOPLAY_MS } from "@/lib/qr-title-model";
import type { QrTitleSlide } from "@/lib/qr-title-model";
import type { QrLocale } from "@/lib/qr-customer-language";
import { qrText } from "@/lib/qr-copy";

export type { QrTitleSlide } from "@/lib/qr-title-model";

export default function QrTitleCarousel({ photos, photoHeightPx, viewportHeightPx, fixedHero = false, onExitRequest, exitDisabled = false, onTap, locale = "ko" }: { photos: QrTitleSlide[]; photoHeightPx?: number; viewportHeightPx?: number; fixedHero?: boolean; onExitRequest?: () => void; exitDisabled?: boolean; onTap?: () => void; locale?: QrLocale }) {
  const [trackIndex, setTrackIndex] = useState(photos.length > 1 ? 1 : 0);
  const [visible, setVisible] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [transitioning, setTransitioning] = useState(true);
  const start = useRef<{ x: number; y: number } | null>(null);
  const root = useRef<HTMLElement>(null);
  const count = photos.length;
  const activeIndex = count ? (trackIndex - 1 + count) % count : 0;
  const slides = count > 1 ? [photos[count - 1], ...photos, photos[0]] : photos;

  useEffect(() => {
    const node = fixedHero ? document.querySelector<HTMLElement>("[data-qr-content-start]") : root.current;
    if (!node || !count) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.05 });
    observer.observe(node);
    return () => observer.disconnect();
  }, [count, fixedHero]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduceMotion(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (count < 2 || !visible || reduceMotion) return;
    const timer = window.setTimeout(() => { setTransitioning(true); setTrackIndex(index => index + 1); }, QR_TITLE_AUTOPLAY_MS);
    return () => window.clearTimeout(timer);
  }, [count, visible, reduceMotion, trackIndex]);

  if (!count) return null;

  const go = (direction: number) => {
    if (count < 2) return;
    if (reduceMotion) {
      setTransitioning(false);
      setTrackIndex(index => ((index - 1 + direction + count) % count) + 1);
    } else {
      setTransitioning(true);
      setTrackIndex(index => index + direction);
    }
  };
  const onTouchStart = (event: TouchEvent<HTMLElement>) => {
    if (event.target instanceof Element && event.target.closest("button, a, input, select, textarea")) {
      start.current = null;
      return;
    }
    const touch = event.touches[0];
    if (touch) start.current = { x: touch.clientX, y: touch.clientY };
  };
  const onTouchEnd = (event: TouchEvent<HTMLElement>) => {
    const initial = start.current;
    const touch = event.changedTouches[0];
    start.current = null;
    if (!initial || !touch) return;
    const dx = touch.clientX - initial.x;
    const dy = touch.clientY - initial.y;
    const intent = getQrHeroTouchIntent(dx, dy);
    if (intent === "left") go(1);
    else if (intent === "right") go(-1);
    else if (intent === "tap") onTap?.();
  };
  const onTransitionEnd = () => {
    if (count < 2) return;
    if (trackIndex === count + 1 || trackIndex === 0) {
      setTransitioning(false);
      setTrackIndex(trackIndex === count + 1 ? 1 : count);
    }
  };

  return <section aria-label={qrText(locale, "storePhotos")} className={`${fixedHero ? "fixed inset-x-0 top-0 z-0 w-full aspect-[4/3]" : "relative w-full aspect-[4/3]"} touch-pan-y overflow-hidden bg-slate-100`} data-qr-fixed-hero={fixedHero ? "true" : undefined} data-qr-title-carousel onTouchCancel={() => { start.current = null; }} onTouchEnd={onTouchEnd} onTouchStart={onTouchStart} ref={root} style={viewportHeightPx !== undefined ? { height: viewportHeightPx } : photoHeightPx !== undefined ? { height: photoHeightPx } : undefined}>
    <div className="relative w-full overflow-hidden" style={photoHeightPx === undefined ? { height: "100%" } : { height: photoHeightPx }}>
      <div className={`flex h-full w-full ${transitioning && !reduceMotion ? "transition-transform duration-500 ease-out" : ""}`} onTransitionEnd={onTransitionEnd} style={{ transform: `translateX(-${trackIndex * 100}%)` }}>
        {slides.map((photo, slideIndex) => <div aria-hidden={slideIndex !== trackIndex} className="relative h-full w-full shrink-0" key={`${photo.id}-${slideIndex}`}>
          <Image alt={photo.alt} className="object-cover" fill priority={slideIndex === (count > 1 ? 1 : 0)} sizes="100vw" src={photo.imageUrl} unoptimized />
        </div>)}
      </div>
    </div>
    {fixedHero && onExitRequest && <button aria-label={qrText(locale, "exit")} className="absolute right-2 top-2 z-10 grid size-11 place-items-center rounded-full text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-wait disabled:opacity-70" data-qr-hero-exit disabled={exitDisabled} onClick={event => { event.stopPropagation(); onExitRequest(); }} onTouchStart={event => event.stopPropagation()} type="button">
      <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-slate-950/65 text-[28px] font-light leading-none shadow-sm">×</span>
    </button>}
    {count > 1 && <div aria-label={qrText(locale, "choosePhoto")} className="absolute inset-x-0 bottom-3 flex justify-center gap-2">{photos.map((photo, dotIndex) => <button aria-current={activeIndex === dotIndex ? "true" : undefined} aria-label={qrText(locale, "photoNumber", { number:dotIndex + 1 })} className={`h-2.5 rounded-full shadow-sm ${activeIndex === dotIndex ? "w-5 bg-white" : "w-2.5 bg-white/60"}`} key={photo.id} onClick={() => { setTransitioning(!reduceMotion); setTrackIndex(dotIndex + 1); }} type="button" />)}</div>}
  </section>;
}
