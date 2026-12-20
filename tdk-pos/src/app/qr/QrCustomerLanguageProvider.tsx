"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { QR_CUSTOMER_LANGUAGE_OPTIONS, QR_CUSTOMER_LANGUAGE_STORAGE_KEY, QR_SUPPORTED_LOCALES, isQrCustomerLanguage, resolveQrCustomerLocale, type QrLocale } from "@/lib/qr-customer-language";
import { qrText } from "@/lib/qr-copy";

type QrCustomerLanguageContextValue = {
  locale: QrLocale;
  languageSelectionRevision: number;
  selectLocale: (locale: QrLocale) => void;
  openLanguageSettings: () => void;
};

const QrCustomerLanguageContext = createContext<QrCustomerLanguageContextValue | null>(null);

export function useQrCustomerLanguage() {
  const context = useContext(QrCustomerLanguageContext);
  if (!context) throw new Error("useQrCustomerLanguage must be used within QrCustomerLanguageProvider");
  return context;
}

export default function QrCustomerLanguageProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<QrLocale>("ko");
  const [initialized, setInitialized] = useState(false);
  const [languageDialogOpen, setLanguageDialogOpen] = useState(false);
  const [languageSelectionRevision, setLanguageSelectionRevision] = useState(0);

  useEffect(() => {
    let saved: string | null = null;
    let languages: readonly unknown[] = [];
    try { saved = window.localStorage.getItem(QR_CUSTOMER_LANGUAGE_STORAGE_KEY); } catch { /* Browser storage may be unavailable. */ }
    try { languages = navigator.languages?.length ? navigator.languages : [navigator.language]; } catch { /* Use Korean when language information is unavailable. */ }
    const timer = window.setTimeout(() => {
      setLocale(resolveQrCustomerLocale(saved, languages));
      setInitialized(true);
    }, 0);
    const onStorage = (event: StorageEvent) => {
      if (event.key === QR_CUSTOMER_LANGUAGE_STORAGE_KEY && isQrCustomerLanguage(event.newValue)) setLocale(event.newValue);
    };
    window.addEventListener("storage", onStorage);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => { if (initialized) document.documentElement.lang = locale; }, [initialized, locale]);
  useEffect(() => {
    if (!languageDialogOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setLanguageDialogOpen(false); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [languageDialogOpen]);

  const selectLocale = useCallback((next: QrLocale) => {
    if (!QR_SUPPORTED_LOCALES.includes(next)) return;
    setLocale(next);
    setLanguageSelectionRevision(current => current + 1);
    try { window.localStorage.setItem(QR_CUSTOMER_LANGUAGE_STORAGE_KEY, next); } catch { /* Keep the current-page selection if persistence is unavailable. */ }
    setLanguageDialogOpen(false);
  }, []);
  const openLanguageSettings = useCallback(() => setLanguageDialogOpen(true), []);
  const value = useMemo(() => ({ locale, languageSelectionRevision, selectLocale, openLanguageSettings }), [locale, languageSelectionRevision, selectLocale, openLanguageSettings]);

  return <QrCustomerLanguageContext.Provider value={value}>
    {initialized && children}
    {languageDialogOpen && <div className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-950/45 p-0 sm:items-center sm:p-4" onClick={() => setLanguageDialogOpen(false)}>
      <section aria-labelledby="qr-language-title" aria-modal="true" className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl" onClick={event => event.stopPropagation()} role="dialog">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold" id="qr-language-title">{qrText(locale, "languageTitle")}</h2>
          <button aria-label={qrText(locale, "close")} className="grid size-10 shrink-0 place-items-center rounded-full bg-slate-100 text-xl" onClick={() => setLanguageDialogOpen(false)} type="button">×</button>
        </div>
        <p className="mt-1 text-sm text-slate-600">{qrText(locale, "languagePartial")}</p>
        <ul className="mt-4 space-y-1">
          {QR_CUSTOMER_LANGUAGE_OPTIONS.map(option => {
            const selected = option.locale === locale;
            const disabled = option.availability === "preparing";
            return <li key={option.locale}>
              <button aria-pressed={selected} className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-xl px-3 text-left ${selected ? "bg-blue-50 text-blue-800" : "text-slate-800"} ${disabled ? "cursor-not-allowed opacity-55" : "active:bg-slate-100"}`}
                disabled={disabled} onClick={() => isQrCustomerLanguage(option.locale) && selectLocale(option.locale)} type="button">
                <span className="font-semibold">{option.label}</span>
                <span className="flex items-center gap-2 text-xs text-slate-500">
                  {option.availability === "partial" ? qrText(locale, "partial") : option.availability === "fallback" ? qrText(locale, "fallback") : option.availability === "preparing" ? qrText(locale, "preparing") : ""}
                  {selected && <svg aria-label={qrText(locale, "selected")} className="size-5 text-blue-700" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="m5 12 4 4L19 6" /></svg>}
                </span>
              </button>
            </li>;
          })}
        </ul>
      </section>
    </div>}
  </QrCustomerLanguageContext.Provider>;
}
