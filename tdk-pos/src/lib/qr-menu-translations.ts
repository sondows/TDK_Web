import type { QrLocale } from "./qr-customer-language";

/** Only customer-visible values, never translation hashes or management metadata. */
export type QrMenuTranslations = Record<string, Partial<Record<Exclude<QrLocale, "ko">, string>>>;

export function qrTranslatedText(translations: QrMenuTranslations | undefined, locale: QrLocale, key: string, fallback: string): string {
  return locale === "ko" ? fallback : translations?.[key]?.[locale] || fallback;
}

/** Order snapshots may be translated only when they still match the current item. */
export function qrTranslatedSnapshot(translations: QrMenuTranslations | undefined, locale: QrLocale, key: string, snapshot: string, current: string | undefined): string {
  return current === snapshot ? qrTranslatedText(translations, locale, key, snapshot) : snapshot;
}
