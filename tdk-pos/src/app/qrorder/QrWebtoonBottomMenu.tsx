"use client";

import { useRef, useState } from "react";
import { useQrCustomerLanguage } from "@/app/qr/QrCustomerLanguageProvider";
import { qrText } from "@/lib/qr-copy";
import { QR_BOTTOM_NAV_HEIGHT, QrHomeIcon, QrLanguageIcon, QrOrderIcon, QrWebtoonIcon } from "./QrBottomNavigation";

export default function QrWebtoonBottomMenu({ mode, onHome, onList, onOrder }: {
  mode: "list" | "reader";
  onHome: () => void;
  onList: () => void;
  onOrder: () => void;
}) {
  const { locale, openLanguageSettings } = useQrCustomerLanguage();
  const actionClass = `flex ${mode === "list" ? "min-h-[4.5rem]" : "h-16 min-h-0"} min-w-0 flex-col items-center justify-center gap-0.5 text-center transition-colors active:bg-[#E5E7EB] focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-gray-500`;
  const [menuOpen, setMenuOpen] = useState(false);
  const drag = useRef<{ y: number; dragged: boolean } | null>(null);
  const suppressClick = useRef(false);
  const items = <>
    <button aria-label={qrText(locale, "home")} className={`${actionClass} text-slate-600`} onClick={onHome} type="button"><QrHomeIcon /><span className="px-1 text-[11px] leading-tight">{qrText(locale, "home")}</span></button>
    <button aria-label={qrText(locale, "webtoonList")} className={`${actionClass} text-slate-600`} onClick={onList} type="button"><QrWebtoonIcon /><span className="px-1 text-[11px] leading-tight">{qrText(locale, "webtoonList")}</span></button>
    <button aria-label={qrText(locale, "language")} className={`${actionClass} text-slate-600`} onClick={openLanguageSettings} type="button"><QrLanguageIcon /><span className="px-1 text-[11px] leading-tight">{qrText(locale, "language")}</span></button>
    <button aria-label={qrText(locale, "order")} className={`${actionClass} font-bold text-blue-700`} onClick={onOrder} type="button"><QrOrderIcon /><span className="px-1 text-[11px] leading-tight">{qrText(locale, "order")}</span></button>
  </>;

  if (mode === "list") return <nav aria-label={qrText(locale, "bottomMenu")} className="mx-auto grid w-full max-w-2xl shrink-0 grid-cols-4 border-t border-[#D1D5DB] bg-[#F3F4F6] pb-[env(safe-area-inset-bottom)]" style={{ minHeight: QR_BOTTOM_NAV_HEIGHT }}>{items}</nav>;

  return <div className="absolute inset-x-0 bottom-0 z-10 flex flex-col items-center pb-[env(safe-area-inset-bottom)]">
    <button aria-label={qrText(locale, menuOpen ? "hideReaderMenu" : "showReaderMenu")} aria-expanded={menuOpen} className="h-7 w-16 touch-none rounded-t-full bg-white/90 shadow-[0_-2px_12px_rgba(0,0,0,0.14)]" onClick={() => { if (suppressClick.current) { suppressClick.current = false; return; } setMenuOpen(open => !open); }} onPointerDown={event => { suppressClick.current = false; event.currentTarget.setPointerCapture(event.pointerId); drag.current = { y: event.clientY, dragged: false }; }} onPointerMove={event => { if (drag.current && Math.abs(event.clientY - drag.current.y) > 16) drag.current.dragged = true; }} onPointerUp={event => { const state = drag.current; if (state?.dragged) { suppressClick.current = true; setMenuOpen(event.clientY < state.y); } drag.current = null; }} onPointerCancel={() => { drag.current = null; suppressClick.current = false; }} type="button"><span aria-hidden="true" className="mx-auto block h-1 w-8 rounded-full bg-slate-400" /></button>
    <div className={`w-full overflow-hidden transition-[height] duration-300 ${menuOpen ? "h-16" : "h-0"}`} inert={!menuOpen}>
      <nav aria-label={qrText(locale, "bottomMenu")} className="mx-auto grid h-16 w-full max-w-2xl grid-cols-4 bg-white/95 shadow-[0_-2px_16px_rgba(0,0,0,0.08)] backdrop-blur">{items}</nav>
    </div>
  </div>;
}
