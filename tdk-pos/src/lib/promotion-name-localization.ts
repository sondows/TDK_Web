import { parseMenuTranslationImport } from "@/lib/menu-translation-text";
import type { QrLocale } from "@/lib/qr-customer-language";

export const PROMOTION_NAME_LOCALES = ["en", "ja", "zh-CN", "zh-TW"] as const satisfies readonly Exclude<QrLocale, "ko">[];
export type PromotionNameLocale = typeof PROMOTION_NAME_LOCALES[number];
export type PromotionNameTranslations = Partial<Record<PromotionNameLocale, string>>;
export const PROMOTION_NAME_MAX_LENGTH = 150;

/** Omitted languages and blank text are empty translations. Reject unknown locales and malformed names. */
export function normalizePromotionNameTranslations(value: unknown): PromotionNameTranslations | null {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some(key => !(PROMOTION_NAME_LOCALES as readonly string[]).includes(key))) return null;
  const source = value as Record<string, unknown>;
  const result: PromotionNameTranslations = {};
  for (const locale of PROMOTION_NAME_LOCALES) {
    if (!Object.hasOwn(source, locale)) continue;
    const raw = source[locale];
    if (typeof raw !== "string") return null;
    const text = raw.trim();
    if (text.length > PROMOTION_NAME_MAX_LENGTH || /[\u0000-\u001f\u007f\u2028\u2029]/u.test(text)) return null;
    if (text) result[locale] = text;
  }
  return result;
}

export function parseStoredPromotionNameTranslations(value: unknown): PromotionNameTranslations | null {
  if (value === null) return {};
  try { return normalizePromotionNameTranslations(typeof value === "string" ? JSON.parse(value) as unknown : value); }
  catch { return null; }
}

export function parsePromotionNameImport(input: string) {
  const parsed = parseMenuTranslationImport(input, true, { rejectDefaultLabels: true });
  if (parsed.status !== "ok") return parsed;
  const translations = normalizePromotionNameTranslations(Object.fromEntries(PROMOTION_NAME_LOCALES.map((locale, index) => [locale, parsed.values[index]])));
  if (!translations) return { status: "invalid-name" as const };
  return { status: "ok" as const, translations };
}

export function resolvePromotionName(item: { name: string; nameTranslations?: PromotionNameTranslations }, locale: QrLocale) {
  const translation = locale === "ko" ? undefined : item.nameTranslations?.[locale];
  return typeof translation === "string" && translation.trim() ? translation.trim() : item.name;
}
