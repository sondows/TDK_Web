"use client";

import Image from "next/image";
import { useState } from "react";
import { DEFAULT_QR_AUTH_GUIDE, type QrAuthGuide } from "@/lib/qr-auth-guide-model";
import { qrText } from "@/lib/qr-copy";
import type { QrLocale } from "@/lib/qr-customer-language";

const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "←", "0", "C"];

function MonitorPhoto({ src, locale }: { src: string | null; locale: QrLocale }) {
  const [failed, setFailed] = useState(false);
  return <div className="relative mx-auto h-[min(20dvh,9rem)] w-full overflow-hidden rounded-xl bg-slate-50">
    {src && !failed
      ? <Image alt={qrText(locale, "monitor")} className="object-contain" fill onError={() => setFailed(true)} sizes="(max-width: 448px) 100vw, 408px" src={src} unoptimized />
      : <div className="grid h-full place-content-center justify-items-center gap-1 text-xs font-medium text-slate-600">
        <span aria-hidden="true" className="h-7 w-11 rounded border-2 border-slate-400" />
        {qrText(locale, "monitor")}
      </div>}
  </div>;
}

export default function QrAuthGuidePanel({ guide, code = "", disabled = false, closeDisabled = false, titleId, onClose, onKey, children, locale = "ko" }: {
  guide: QrAuthGuide;
  code?: string;
  disabled?: boolean;
  closeDisabled?: boolean;
  titleId?: string;
  onClose?: () => void;
  onKey?: (key: string) => void;
  children?: React.ReactNode;
  locale?: QrLocale;
}) {
  return <>
    <div className="mb-3 flex items-center gap-2">
      <h2 className="min-w-0 flex-1 break-words text-lg font-extrabold text-slate-900" id={titleId}>{guide.title === DEFAULT_QR_AUTH_GUIDE.title ? qrText(locale, "authTitle") : guide.title}</h2>
      {onClose && <button aria-label={qrText(locale, "close")} className="size-11 shrink-0 rounded-full bg-slate-100 text-xl text-slate-700 disabled:opacity-50" disabled={closeDisabled} onClick={onClose} type="button">×</button>}
    </div>
    <MonitorPhoto key={guide.imageUrl} locale={locale} src={guide.imageUrl} />
    <p className="mt-3 break-words text-center text-sm font-semibold text-slate-700">{guide.message === DEFAULT_QR_AUTH_GUIDE.message ? qrText(locale, "authInstructions") : guide.message}</p>
    <div aria-label={qrText(locale, "codeProgress", { count:code.length })} aria-live="polite" className="my-3 flex justify-center gap-2" role="status">
      {[0, 1].map(index => <span aria-hidden="true" className="grid size-11 place-items-center rounded-lg border border-slate-300 bg-slate-50 text-2xl font-extrabold tabular-nums text-slate-900" key={index}>{code[index]}</span>)}
    </div>
    <div aria-label={qrText(locale, "keypad")} className="grid grid-cols-3 gap-1.5" role="group">
      {keys.map(key => <button
        aria-label={key === "←" ? qrText(locale, "backspace") : key === "C" ? qrText(locale, "clearDigits") : undefined}
        className="min-h-11 touch-manipulation rounded-lg bg-slate-100 text-lg font-bold text-slate-900 active:bg-blue-100 focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-60"
        disabled={disabled || !onKey} key={key} onClick={() => onKey?.(key)} type="button">{key}</button>)}
    </div>
    {children}
  </>;
}
