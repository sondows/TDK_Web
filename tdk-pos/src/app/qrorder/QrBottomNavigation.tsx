"use client";

import Link from "next/link";
import { useQrCustomerLanguage } from "@/app/qr/QrCustomerLanguageProvider";
import QrFanControl from "./QrFanControl";
import { qrText } from "@/lib/qr-copy";

export const QR_BOTTOM_NAV_HEIGHT = "calc(4.5rem + 1px + env(safe-area-inset-bottom))";
const actionClass = "flex min-h-[4.5rem] min-w-0 flex-col items-center justify-center gap-0.5 text-center transition-colors active:bg-[#E5E7EB] disabled:cursor-not-allowed disabled:text-slate-400 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-gray-500";

export default function QrBottomNavigation({ mode = "history", fanDisabled = false, orderDisabled = false, homeDisabled = false, sendDisabled = false, covered = false, inactive = false, onHome, onSend }: {
  mode?: "history" | "order";
  fanDisabled?: boolean;
  orderDisabled?: boolean;
  homeDisabled?: boolean;
  sendDisabled?: boolean;
  covered?: boolean;
  inactive?: boolean;
  onHome?: () => void;
  onSend?: () => void;
}) {
  const { openLanguageSettings, locale } = useQrCustomerLanguage();
  return <nav aria-label={qrText(locale, "bottomMenu")} className={`${mode === "history" ? "fixed inset-x-0 bottom-0 z-50 grid-cols-4" : "relative shrink-0 grid-cols-3"} mx-auto grid w-full max-w-2xl border-t border-[#D1D5DB] bg-[#F3F4F6] pb-[env(safe-area-inset-bottom)] ${covered ? "invisible" : ""}`} data-qr-bottom-nav inert={covered || inactive}>
    {mode === "history" ? <QrFanControl disabled={fanDisabled} /> : <button className={`${actionClass} text-slate-600`} disabled={homeDisabled} onClick={onHome} type="button">
      <svg aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5M9 21v-7h6v7" /></svg><span className="px-1 text-[11px] leading-tight">{qrText(locale, "home")}</span>
    </button>}
    {mode === "history" && <button className={`${actionClass} text-slate-600`} onClick={() => window.dispatchEvent(new Event("qr-webtoon-open-list"))} type="button">
      <svg aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M12 6c-2-2-5-2.5-9-1.5v13c4-1 7-.5 9 1.5m0-13c2-2 5-2.5 9-1.5v13c-4-1-7-.5-9 1.5m0-13v13" /></svg><span className="px-1 text-[11px] leading-tight">{qrText(locale, "webtoons")}</span>
    </button>}
    <button className={`${actionClass} text-slate-600`} onClick={openLanguageSettings} type="button">
      <svg aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" /></svg><span className="px-1 text-[11px] leading-tight">{qrText(locale, "language")}</span>
    </button>
    {mode === "order" ? <button className={`${actionClass} font-bold text-blue-700`} disabled={sendDisabled} onClick={onSend} type="button">
      <svg aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z" /></svg><span className="px-1 text-[11px] leading-tight">{qrText(locale, "sendOrder")}</span>
    </button> : orderDisabled ? <button className={`${actionClass} text-blue-700`} disabled type="button"><QrOrderIcon /><span className="px-1 text-[11px] leading-tight">{qrText(locale, "order")}</span></button> : <Link className={`${actionClass} font-bold text-blue-700`} href="/qrorder/order" prefetch={false}><QrOrderIcon /><span className="px-1 text-[11px] leading-tight">{qrText(locale, "order")}</span></Link>}
  </nav>;
}

export function QrHomeIcon() {
  return <svg aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5M9 21v-7h6v7" /></svg>;
}

export function QrWebtoonIcon() {
  return <svg aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M12 6c-2-2-5-2.5-9-1.5v13c4-1 7-.5 9 1.5m0-13c2-2 5-2.5 9-1.5v13c-4-1-7-.5-9-1.5m0-13v13" /></svg>;
}

export function QrLanguageIcon() {
  return <svg aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" /></svg>;
}

export function QrOrderIcon() {
  return <svg aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M3 4h2l2.2 10.2a2 2 0 0 0 2 1.6h7.9a2 2 0 0 0 1.9-1.4L21 8H6" /><circle cx="10" cy="20" r="1" /><circle cx="18" cy="20" r="1" /></svg>;
}
