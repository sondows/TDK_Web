export type QrLocale = "ko" | "en" | "ja" | "zh-CN" | "zh-TW";

export type QrCustomerLanguageOption = {
  locale: QrLocale;
  label: string;
  availability: "ready" | "partial" | "fallback" | "preparing";
};

export const QR_CUSTOMER_LANGUAGE_STORAGE_KEY = "tdkon:qr-locale:v1";
export const QR_SUPPORTED_LOCALES: QrLocale[] = ["ko", "en", "zh-CN", "ja", "zh-TW"];

export const QR_CUSTOMER_LANGUAGE_OPTIONS: QrCustomerLanguageOption[] = [
  { locale: "ko", label: "한국어", availability: "ready" },
  { locale: "en", label: "English", availability: "partial" },
  { locale: "ja", label: "日本語", availability: "partial" },
  { locale: "zh-CN", label: "简体中文", availability: "partial" },
  { locale: "zh-TW", label: "繁體中文", availability: "fallback" },
];

export function isQrCustomerLanguage(value: unknown): value is QrLocale {
  return typeof value === "string" && QR_SUPPORTED_LOCALES.includes(value as QrLocale);
}

/** Resolve a valid language tag; unsupported or malformed tags have no mapping. */
export function normalizeQrLocale(value: unknown): QrLocale | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const locale = new Intl.Locale(value.trim().replaceAll("_", "-"));
    if (locale.language === "ko" || locale.language === "en" || locale.language === "ja") return locale.language;
    if (locale.language !== "zh") return null;
    if (locale.script === "Hans") return "zh-CN";
    if (locale.script === "Hant") return "zh-TW";
    return ["TW", "HK", "MO"].includes(locale.region ?? "") ? "zh-TW" : "zh-CN";
  } catch { return null; }
}

export function qrLocaleFromPreferences(languages: readonly unknown[]): QrLocale {
  let hasValidLanguage = false;
  for (const value of languages) {
    if (typeof value !== "string" || !value.trim()) continue;
    try { new Intl.Locale(value.trim().replaceAll("_", "-")); hasValidLanguage = true; } catch { continue; }
    const locale = normalizeQrLocale(value);
    if (locale) return locale;
  }
  return hasValidLanguage ? "en" : "ko";
}

export function resolveQrCustomerLocale(saved: unknown, languages: readonly unknown[]): QrLocale {
  return normalizeQrLocale(saved) ?? qrLocaleFromPreferences(languages);
}
