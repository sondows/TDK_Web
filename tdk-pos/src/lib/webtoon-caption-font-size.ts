export const CAPTION_FONT_SIZE_MIN = 1;
export const CAPTION_FONT_SIZE_MAX = 16;

export function parseCaptionFontSizeInput(value: string): number | null {
  if (!/^\d+$/u.test(value)) return null;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) return null;
  return Math.max(CAPTION_FONT_SIZE_MIN, Math.min(CAPTION_FONT_SIZE_MAX, parsed));
}

export function normalizeCaptionFontSize(current: number): number {
  const safeCurrent = Number.isFinite(current) ? Math.round(current) : CAPTION_FONT_SIZE_MIN;
  return Math.max(CAPTION_FONT_SIZE_MIN, Math.min(CAPTION_FONT_SIZE_MAX, safeCurrent));
}

export function stepCaptionFontSize(current: number, direction: -1 | 1): number {
  return normalizeCaptionFontSize(normalizeCaptionFontSize(current) + direction);
}
