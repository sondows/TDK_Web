"use client";

import { useQrCustomerLanguage } from "@/app/qr/QrCustomerLanguageProvider";
import { qrText } from "@/lib/qr-copy";
import { useEffect, useRef } from "react";

export default function WebtoonBrandHeader() {
  const { locale } = useQrCustomerLanguage();
  const headerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    let parent = header.parentElement;
    while (parent && parent !== document.body && !/^(auto|scroll|overlay)$/.test(getComputedStyle(parent).overflowY)) parent = parent.parentElement;
    const scroller = parent && parent !== document.body ? parent : null;
    const target = scroller ?? window;
    const anchorTarget = scroller ?? document.documentElement;
    const previousAnchor = anchorTarget.style.overflowAnchor;
    anchorTarget.style.overflowAnchor = "none";
    let frame = 0;
    const update = () => {
      frame = 0;
      const progress = Math.min(1, Math.max(0, (scroller ? scroller.scrollTop : window.scrollY) / 40));
      header.style.setProperty("--webtoon-header-height", `${44 - 12 * progress}px`);
      header.style.setProperty("--webtoon-icon-size", `${20 - 6 * progress}px`);
      header.style.setProperty("--webtoon-brand-size", `${14 - 2 * progress}px`);
      header.style.setProperty("--webtoon-store-size", `${12 - 2 * progress}px`);
      header.style.setProperty("--webtoon-brand-gap", `${8 - 3 * progress}px`);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    target.addEventListener("scroll", onScroll, { passive: true });
    return () => { target.removeEventListener("scroll", onScroll); if (frame) cancelAnimationFrame(frame); anchorTarget.style.overflowAnchor = previousAnchor; };
  }, []);

  return <div className="sticky top-0 z-30 w-full bg-[#DFE8F2] pt-[env(safe-area-inset-top)]" style={{ overflowAnchor: "none" }} ref={headerRef} data-webtoon-brand-header>
    <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-2 px-4" style={{ height: "var(--webtoon-header-height, 44px)" }}>
      <div className="flex min-w-0 items-center font-bold text-slate-900" style={{ gap: "var(--webtoon-brand-gap, 8px)", fontSize: "var(--webtoon-brand-size, 14px)" }}>
        <svg aria-hidden="true" className="shrink-0" style={{ width: "var(--webtoon-icon-size, 20px)", height: "var(--webtoon-icon-size, 20px)" }} fill="none" viewBox="0 0 24 24"><path d="M12 6c-2-2-5-2.5-9-1.5v13c4-1 7-.5 9 1.5m0-13c2-2 5-2.5 9-1.5v13c-4-1-7-.5-9 1.5m0-13v13" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></svg>
        <span className="whitespace-nowrap">{qrText(locale, "webtoons")}</span>
      </div>
      <span className="shrink-0 whitespace-nowrap font-medium text-[#06451C]" style={{ fontSize: "var(--webtoon-store-size, 12px)" }}>탑동김치찌개</span>
    </div>
  </div>;
}
