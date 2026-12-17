export const QR_CONTENT_SCREENS = ["order_history", "order"] as const;
export const QR_CONTENT_POSITIONS = ["top", "bottom"] as const;
export const QR_CONTENT_TYPES = ["text", "webtoon", "notice"] as const;
export const QR_CONTENT_LOCALES = ["ko", "en", "ja", "zh-CN", "zh-TW"] as const;

export type QrContentScreen = typeof QR_CONTENT_SCREENS[number];
export type QrContentPosition = typeof QR_CONTENT_POSITIONS[number];
export type QrContentType = typeof QR_CONTENT_TYPES[number];
export type QrContentLocale = typeof QR_CONTENT_LOCALES[number];
export type QrContentTranslations = Partial<Record<QrContentLocale, string>>;
export const QR_CONTENT_TEXT_MAX_LENGTH = 20_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function isQrContentScreen(value: unknown): value is QrContentScreen {
  return typeof value === "string" && (QR_CONTENT_SCREENS as readonly string[]).includes(value);
}

export function isQrContentPosition(value: unknown): value is QrContentPosition {
  return typeof value === "string" && (QR_CONTENT_POSITIONS as readonly string[]).includes(value);
}

export function isQrContentType(value: unknown): value is QrContentType {
  return typeof value === "string" && (QR_CONTENT_TYPES as readonly string[]).includes(value);
}

export function isQrContentLocale(value: unknown): value is QrContentLocale {
  return typeof value === "string" && (QR_CONTENT_LOCALES as readonly string[]).includes(value);
}

export function normalizeQrContentTranslations(value: unknown): QrContentTranslations | null {
  if (!isRecord(value) || Object.keys(value).some(key => !isQrContentLocale(key))) return null;
  const result: QrContentTranslations = {};
  for (const locale of QR_CONTENT_LOCALES) {
    if (!(locale in value)) continue;
    const text = value[locale];
    if (typeof text !== "string" || text.length > QR_CONTENT_TEXT_MAX_LENGTH || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(text)) return null;
    result[locale] = text;
  }
  return result.ko?.trim() ? result : null;
}

export function parseQrContentTranslations(value: string | null): QrContentTranslations | null {
  if (value === null) return null;
  try { return normalizeQrContentTranslations(JSON.parse(value) as unknown); } catch { return null; }
}

export function resolveQrContentText(translations: QrContentTranslations, locale: string): string {
  const selected = isQrContentLocale(locale) ? translations[locale] : undefined;
  return selected?.trim() ? selected : translations.ko ?? "";
}

export function isQrContentId(value: unknown): value is string {
  return typeof value === "string" && /^[1-9]\d{0,14}$/.test(value);
}

export function parseQrContentArea(screen: unknown, position: unknown) {
  return isQrContentScreen(screen) && isQrContentPosition(position) ? { screen, position } : null;
}

export function mergeQrContentTranslations(current: QrContentTranslations, patch: unknown): QrContentTranslations | null {
  if (!isRecord(patch) || Object.keys(patch).some(key => !isQrContentLocale(key))) return null;
  const merged: Record<string, unknown> = { ...current };
  for (const [locale, text] of Object.entries(patch)) merged[locale] = text;
  return normalizeQrContentTranslations(merged);
}
